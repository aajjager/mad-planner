from typing import Annotated, Literal
from pathlib import Path
from uuid import uuid4
from ipaddress import ip_address

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from sqlalchemy.orm import Session

from madplanner.core.config import get_settings
from madplanner.db.session import get_session
from madplanner.models import FamilyRole
from madplanner.schemas.account import (
    AccountResponse,
    AdminFamilyResponse,
    FamilyMemberResponse,
    FamilyMemberRoleUpdate,
    FamilySettingsResponse,
    FamilySettingsUpdate,
    FeedbackBatchCompleteRequest,
    FeedbackBatchCompleteResponse,
    FeedbackCreateRequest,
    FeedbackResponse,
    FeedbackReviewRequest,
    FeedbackAnswerRequest,
    InvitationAcceptRequest,
    InvitationCreateRequest,
    InvitationPreviewResponse,
    InvitationResponse,
    LoginRequest,
    MfaChallengeResponse,
    MfaLoginRequest,
    MfaConfirmRequest,
    MfaEnrollmentResponse,
    MfaDisableRequest,
    MfaRecoveryCodesResponse,
    ManagedInvitationResponse,
    NewFamilyInvitationCreateRequest,
    OwnerSetupRequest,
    PasswordResetLinkResponse,
    PasswordResetPreviewResponse,
    PasswordResetRequest,
    PersonalPreferencesUpdate,
    RecipeTypeCreate,
    RecipeTypeResponse,
    SecurityEventResponse,
    SetupStatusResponse,
)
from madplanner.services.auth import AuthContext, AuthService, MfaChallenge
from madplanner.services.backups import create_database_backup, create_media_backup, remove_media_backup, validate_database_backup

router = APIRouter(prefix="/auth", tags=["authentication"])


def get_auth_service(session: Annotated[Session, Depends(get_session)]) -> AuthService:
    return AuthService(session)


def session_token(request: Request) -> str | None:
    return request.cookies.get(get_settings().session_cookie_name)


def login_ip_address(request: Request) -> str | None:
    """Return a normalized address supplied by our edge proxy or the direct client."""
    candidates = (
        request.headers.get("cf-connecting-ip"),
        request.headers.get("x-real-ip"),
        request.client.host if request.client else None,
    )
    for candidate in candidates:
        if not candidate:
            continue
        try:
            return str(ip_address(candidate.strip()))
        except ValueError:
            continue
    return None


def require_auth(
    token: Annotated[str | None, Depends(session_token)],
    service: Annotated[AuthService, Depends(get_auth_service)],
) -> AuthContext:
    context = service.authenticate(token)
    if context is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return context


def account_response(context: AuthContext) -> AccountResponse:
    return AccountResponse(
        id=context.user.id,
        email=context.user.email,
        display_name=context.user.display_name,
        family_id=context.family.id,
        family_name=context.family.name,
        role=context.role,
        locale=context.user.locale,
        show_nutrition=context.user.show_nutrition,
        dark_mode=context.user.dark_mode,
        accent_theme=context.user.accent_theme,
        browser_notifications_enabled=context.user.browser_notifications_enabled,
        meal_plan_reminders_enabled=context.user.meal_plan_reminders_enabled,
        mfa_enabled=context.user.mfa_enabled,
        is_system_admin=context.user.is_system_admin,
    )


def set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        settings.session_cookie_name,
        token,
        max_age=30 * 24 * 60 * 60,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/",
    )


@router.get("/status", response_model=SetupStatusResponse)
def setup_status(service: Annotated[AuthService, Depends(get_auth_service)]):
    return SetupStatusResponse(setup_required=service.setup_required())


@router.post("/setup", response_model=AccountResponse, status_code=status.HTTP_201_CREATED)
def setup_owner(data: OwnerSetupRequest, response: Response, service: Annotated[AuthService, Depends(get_auth_service)]):
    try:
        context, token = service.create_owner(**data.model_dump())
    except ValueError:
        raise HTTPException(status_code=409, detail="Initial setup is already complete") from None
    set_session_cookie(response, token)
    return account_response(context)


@router.post("/login", response_model=AccountResponse | MfaChallengeResponse)
def login(data: LoginRequest, request: Request, response: Response, service: Annotated[AuthService, Depends(get_auth_service)]):
    result = service.login(data.email, data.password, login_ip_address(request))
    if result is None:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if isinstance(result, MfaChallenge):
        return MfaChallengeResponse(challenge_token=result.token)
    context, token = result
    set_session_cookie(response, token)
    return account_response(context)


@router.post("/login/mfa", response_model=AccountResponse)
def login_mfa(data: MfaLoginRequest, request: Request, response: Response, service: Annotated[AuthService, Depends(get_auth_service)]):
    key = get_settings().mfa_encryption_key
    if key is None or not key.get_secret_value():
        raise HTTPException(status_code=503, detail="MFA encryption is not configured")
    result = service.complete_mfa_login(data.challenge_token, data.code, key.get_secret_value(), login_ip_address(request))
    if result is None:
        raise HTTPException(status_code=401, detail="Invalid or expired authentication code")
    context, token = result
    set_session_cookie(response, token)
    return account_response(context)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, token: Annotated[str | None, Depends(session_token)], service: Annotated[AuthService, Depends(get_auth_service)]):
    service.logout(token)
    response.delete_cookie(get_settings().session_cookie_name, path="/")
    response.status_code = status.HTTP_204_NO_CONTENT


@router.get("/me", response_model=AccountResponse)
def current_account(context: Annotated[AuthContext, Depends(require_auth)]):
    return account_response(context)


def feedback_response(item) -> FeedbackResponse:
    return FeedbackResponse(id=item.id, content=item.content, category=item.category, status=item.status, family_name=item.family.name, submitted_by=item.user.display_name, created_at=item.created_at.isoformat(), reviewed_at=item.reviewed_at.isoformat() if item.reviewed_at else None, completed_at=item.completed_at.isoformat() if item.completed_at else None, completion_seen_at=item.completion_seen_at.isoformat() if item.completion_seen_at else None, attachment_url=item.attachment_url, attachment_name=item.attachment_name, attachment_content_type=item.attachment_content_type, is_question=item.is_question, answer=item.answer, answered_at=item.answered_at.isoformat() if item.answered_at else None, answer_seen_at=item.answer_seen_at.isoformat() if item.answer_seen_at else None)


@router.post("/feedback", response_model=FeedbackResponse, status_code=status.HTTP_201_CREATED)
def submit_feedback(data: FeedbackCreateRequest, context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    item = service.submit_feedback(context, data.content, data.category)
    item.family = context.family
    item.user = context.user
    return feedback_response(item)


@router.post("/feedback/{feedback_id}/attachment", response_model=FeedbackResponse)
async def upload_feedback_attachment(feedback_id: int, request: Request, context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    content_type = request.headers.get("content-type", "").split(";", 1)[0].casefold()
    allowed = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf", "text/plain": ".txt"}
    if content_type not in allowed:
        raise HTTPException(status_code=415, detail="Use a JPEG, PNG, WebP, PDF, or text file")
    content = await request.body()
    if not content or len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Attachments must be 10 MB or smaller")
    item = service.get_user_feedback(context, feedback_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Feedback not found")
    relative = Path("feedback") / str(context.family.id) / f"{uuid4().hex}{allowed[content_type]}"
    target = get_settings().media_root / relative
    target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(content)
    name = request.headers.get("x-file-name", "attachment")[:255]
    item = service.attach_feedback(item, f"/media/{relative.as_posix()}", name, content_type)
    return feedback_response(item)


@router.get("/feedback", response_model=list[FeedbackResponse])
def user_feedback(context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return [feedback_response(item) for item in service.list_user_feedback(context)]


@router.post("/feedback/{feedback_id}/acknowledge", response_model=FeedbackResponse)
def acknowledge_feedback(feedback_id: int, context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    item = service.acknowledge_feedback_completion(context, feedback_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Completed feedback could not be found")
    return feedback_response(item)


@router.patch("/me/preferences", response_model=AccountResponse)
def update_personal_preferences(data: PersonalPreferencesUpdate, context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    service.update_personal_preferences(
        context.user,
        locale=data.locale,
        show_nutrition=data.show_nutrition,
        dark_mode=data.dark_mode,
        accent_theme=data.accent_theme,
        browser_notifications_enabled=data.browser_notifications_enabled,
        meal_plan_reminders_enabled=data.meal_plan_reminders_enabled,
    )
    return account_response(context)


@router.post("/me/mfa/enroll", response_model=MfaEnrollmentResponse)
def enroll_mfa(context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    key = get_settings().mfa_encryption_key
    if key is None or not key.get_secret_value():
        raise HTTPException(status_code=503, detail="MFA encryption is not configured")
    secret, uri = service.start_mfa_enrollment(context, key.get_secret_value())
    return MfaEnrollmentResponse(secret=secret, provisioning_uri=uri)


@router.post("/me/mfa/confirm", response_model=MfaRecoveryCodesResponse)
def confirm_mfa(data: MfaConfirmRequest, context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    key = get_settings().mfa_encryption_key
    if key is None or not key.get_secret_value():
        raise HTTPException(status_code=503, detail="MFA encryption is not configured")
    codes = service.confirm_mfa_enrollment(context, data.code, key.get_secret_value())
    if codes is None:
        raise HTTPException(status_code=400, detail="Invalid authenticator code")
    return MfaRecoveryCodesResponse(recovery_codes=codes)


@router.post("/me/mfa/disable", response_model=AccountResponse)
def disable_mfa(data: MfaDisableRequest, context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    if not service.disable_mfa(context, data.password):
        raise HTTPException(status_code=401, detail="Invalid password")
    return account_response(context)


@router.get("/family/members", response_model=list[FamilyMemberResponse])
def family_members(context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return [
        FamilyMemberResponse(id=item.user.id, email=item.user.email, display_name=item.user.display_name, role=item.role, active_sessions=service.count_sessions(item.user.id, context.family.id))
        for item in service.list_members(context.family.id)
    ]


def require_owner(context: Annotated[AuthContext, Depends(require_auth)]) -> AuthContext:
    if context.role is not FamilyRole.OWNER:
        raise HTTPException(status_code=403, detail="Only a family owner can manage logins")
    return context


def require_system_admin(context: Annotated[AuthContext, Depends(require_auth)]) -> AuthContext:
    if not context.user.is_system_admin:
        raise HTTPException(status_code=403, detail="System administrator permission required")
    return context


@router.post("/admin/backups/database", response_class=FileResponse)
def download_database_backup(_context: Annotated[AuthContext, Depends(require_system_admin)]):
    try:
        backup = create_database_backup(get_settings().database_url.get_secret_value())
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    filename = f"mad-planner-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}.dump"
    return FileResponse(backup, filename=filename, media_type="application/octet-stream", background=BackgroundTask(backup.unlink, missing_ok=True))


@router.post("/admin/backups/media", response_class=FileResponse)
def download_media_backup(_context: Annotated[AuthContext, Depends(require_system_admin)]):
    try:
        backup = create_media_backup(get_settings().media_root)
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    filename = f"mad-planner-media-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}.zip"
    return FileResponse(backup, filename=filename, media_type="application/zip", background=BackgroundTask(remove_media_backup, backup))


@router.post("/admin/backups/validate")
async def validate_uploaded_backup(request: Request, _context: Annotated[AuthContext, Depends(require_system_admin)]):
    try:
        return validate_database_backup(await request.body(), get_settings().database_url.get_secret_value())
    except RuntimeError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.get("/admin/feedback", response_model=list[FeedbackResponse])
def admin_feedback(_context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return [feedback_response(item) for item in service.list_feedback()]


@router.post("/admin/feedback/complete-approved", response_model=FeedbackBatchCompleteResponse)
def complete_approved_feedback(data: FeedbackBatchCompleteRequest, context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return FeedbackBatchCompleteResponse(completed=service.complete_approved_feedback(data.category, context.user.id))


@router.patch("/admin/feedback/{feedback_id}", response_model=FeedbackResponse)
def review_feedback(feedback_id: int, data: FeedbackReviewRequest, context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]):
    try:
        item = service.review_feedback(feedback_id, data.status, context.user.id)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if item is None:
        raise HTTPException(status_code=404, detail="Feedback could not be found")
    return feedback_response(item)


@router.post("/admin/feedback/{feedback_id}/answer", response_model=FeedbackResponse)
def answer_feedback(feedback_id: int, data: FeedbackAnswerRequest, context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]):
    try:
        item = service.answer_feedback(feedback_id, data.answer, context.user.id)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if item is None:
        raise HTTPException(status_code=404, detail="Feedback could not be found")
    return feedback_response(item)


@router.delete("/admin/feedback/{feedback_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_feedback(feedback_id: int, _context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]):
    if not service.delete_archived_feedback(feedback_id):
        raise HTTPException(status_code=404, detail="Archived feedback could not be found")


def require_recipe_editor(context: Annotated[AuthContext, Depends(require_auth)]) -> AuthContext:
    if context.role not in {FamilyRole.OWNER, FamilyRole.EDITOR}:
        raise HTTPException(status_code=403, detail="Recipe editing permission required")
    return context


def require_planner_editor(context: Annotated[AuthContext, Depends(require_auth)]) -> AuthContext:
    if context.role not in {FamilyRole.OWNER, FamilyRole.EDITOR, FamilyRole.PLANNER}:
        raise HTTPException(status_code=403, detail="Planner editing permission required")
    return context


def family_settings_response(context: AuthContext, service: AuthService) -> FamilySettingsResponse:
    rated_count = service.rated_recipe_count(context.family.id)
    return FamilySettingsResponse(
        household_size=context.family.household_size,
        leftovers_enabled=context.family.leftovers_enabled,
        cooking_mode_enabled=context.family.cooking_mode_enabled,
        plan_reminders_enabled=context.family.plan_reminders_enabled,
        plan_reminder_weeks=context.family.plan_reminder_weeks,
        planning_suggestion_mode=context.family.planning_suggestion_mode,
        rating_filter_enabled=context.family.rating_filter_enabled,
        rating_minimum=context.family.rating_minimum,
        rating_target_percent=context.family.rating_target_percent,
        rated_recipe_count=rated_count,
        rating_filter_eligible=rated_count >= 10,
        enabled_meal_types=context.family.enabled_meal_types,
    )


@router.get("/family/settings", response_model=FamilySettingsResponse)
def family_settings(context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return family_settings_response(context, service)


@router.put("/family/settings", response_model=FamilySettingsResponse)
def update_family_settings(data: FamilySettingsUpdate, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]):
    try:
        service.update_family_settings(context.family, **data.model_dump())
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return family_settings_response(context, service)


@router.get("/family/recipe-types", response_model=list[RecipeTypeResponse])
def family_recipe_types(context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return [RecipeTypeResponse(id=item.id, name=item.name, meal_type=item.meal_type) for item in service.list_recipe_types(context.family.id)]


@router.post("/family/recipe-types", response_model=RecipeTypeResponse, status_code=status.HTTP_201_CREATED)
def create_family_recipe_type(data: RecipeTypeCreate, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]):
    try:
        item = service.create_recipe_type(context.family.id, data.name, data.meal_type)
    except ValueError:
        raise HTTPException(status_code=409, detail="This recipe type already exists") from None
    return RecipeTypeResponse(id=item.id, name=item.name, meal_type=item.meal_type)


@router.delete("/family/recipe-types/{recipe_type_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_family_recipe_type(recipe_type_id: int, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]) -> Response:
    try:
        deleted = service.delete_recipe_type(context.family.id, recipe_type_id)
    except ValueError:
        raise HTTPException(status_code=409, detail="This recipe type is used by saved recipes") from None
    if not deleted:
        raise HTTPException(status_code=404, detail="Recipe type not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/admin/invitations", response_model=list[ManagedInvitationResponse])
def managed_invitations(context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return [
        ManagedInvitationResponse(id=item.id, intended_email=item.intended_email or "", expires_at=item.expires_at.isoformat(), role=item.role)
        for item in service.list_pending_invitations(context.family.id)
    ]


@router.get("/admin/security-events", response_model=list[SecurityEventResponse])
def security_events(
    context: Annotated[AuthContext, Depends(require_owner)],
    service: Annotated[AuthService, Depends(get_auth_service)],
    category: Literal["all", "successful", "failed", "password", "mfa"] = "all",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
):
    category_types = {
        "successful": ("login_succeeded",),
        "failed": ("login_failed",),
        "password": ("password_reset_created", "password_reset_completed"),
        "mfa": ("mfa_enabled", "mfa_disabled"),
    }
    items = service.list_security_events(context.family.id, event_types=category_types.get(category), limit=limit, offset=offset)
    return [SecurityEventResponse(id=item.id, event_type=item.event_type, user_email=item.user.email if item.user else None, ip_address=item.ip_address, created_at=item.created_at.isoformat()) for item in items]


@router.delete("/admin/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_invitation(invitation_id: int, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]) -> Response:
    if not service.revoke_invitation(context.family.id, invitation_id):
        raise HTTPException(status_code=404, detail="Invitation not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/admin/members/{user_id}/revoke-sessions", status_code=status.HTTP_204_NO_CONTENT)
def revoke_member_sessions(user_id: int, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]) -> Response:
    if not service.revoke_member_sessions(context.family.id, user_id):
        raise HTTPException(status_code=404, detail="Family member not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/admin/members/{user_id}/password-reset", response_model=PasswordResetLinkResponse)
def create_password_reset(user_id: int, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]):
    result = service.create_password_reset(context, user_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Family member not found")
    reset, token = result
    return PasswordResetLinkResponse(token=token, intended_email=reset.user.email, expires_at=reset.expires_at.isoformat())


@router.get("/password-resets/{token}", response_model=PasswordResetPreviewResponse)
def password_reset_preview(token: str, service: Annotated[AuthService, Depends(get_auth_service)]):
    reset = service.get_password_reset(token)
    if reset is None:
        raise HTTPException(status_code=404, detail="Password reset link is invalid or expired")
    return PasswordResetPreviewResponse(intended_email=reset.user.email)


@router.post("/password-resets/{token}", status_code=status.HTTP_204_NO_CONTENT)
def complete_password_reset(token: str, data: PasswordResetRequest, service: Annotated[AuthService, Depends(get_auth_service)]):
    if service.complete_password_reset(token, data.password) is None:
        raise HTTPException(status_code=404, detail="Password reset link is invalid or expired")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/admin/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(user_id: int, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]) -> Response:
    if not service.remove_member(context.family.id, user_id):
        raise HTTPException(status_code=404, detail="Family member not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/admin/members/{user_id}/role", response_model=FamilyMemberResponse)
def update_member_role(user_id: int, data: FamilyMemberRoleUpdate, context: Annotated[AuthContext, Depends(require_owner)], service: Annotated[AuthService, Depends(get_auth_service)]):
    membership = service.update_member_role(context.family.id, user_id, FamilyRole(data.role))
    if membership is None:
        raise HTTPException(status_code=404, detail="Family member not found")
    return FamilyMemberResponse(
        id=membership.user.id,
        email=membership.user.email,
        display_name=membership.user.display_name,
        role=membership.role,
        active_sessions=service.count_sessions(membership.user.id, context.family.id),
    )


@router.post("/family/invitations", response_model=InvitationResponse, status_code=status.HTTP_201_CREATED)
def create_invitation(data: InvitationCreateRequest, context: Annotated[AuthContext, Depends(require_auth)], service: Annotated[AuthService, Depends(get_auth_service)]):
    if context.role is not FamilyRole.OWNER:
        raise HTTPException(status_code=403, detail="Only a family owner can invite members")
    try:
        invitation, token = service.create_invitation(context, data.email, FamilyRole(data.role))
    except ValueError:
        raise HTTPException(status_code=409, detail="An account already exists for this email") from None
    return InvitationResponse(
        token=token,
        family_name=context.family.name,
        intended_email=invitation.intended_email or "",
        expires_at=invitation.expires_at.isoformat(),
        role=invitation.role,
    )


@router.post("/families/invitations", response_model=InvitationResponse, status_code=status.HTTP_201_CREATED)
def create_new_family_invitation(data: NewFamilyInvitationCreateRequest, context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]):
    try:
        family, invitation, token = service.create_new_family_invitation(context, data.family_name, data.email)
    except ValueError:
        raise HTTPException(status_code=409, detail="An account already exists for this email") from None
    return InvitationResponse(token=token, family_name=family.name, intended_email=invitation.intended_email or "", expires_at=invitation.expires_at.isoformat(), role=invitation.role)


@router.get("/admin/families", response_model=list[AdminFamilyResponse])
def list_admin_families(_context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]):
    return [AdminFamilyResponse(id=family.id, name=family.name, members=members, recipes=recipes) for family, members, recipes in service.list_families()]


@router.delete("/admin/families/{family_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_family(family_id: int, context: Annotated[AuthContext, Depends(require_system_admin)], service: Annotated[AuthService, Depends(get_auth_service)]) -> Response:
    if family_id == context.family.id:
        raise HTTPException(status_code=409, detail="You cannot delete the family you are currently using")
    if not service.delete_family(family_id):
        raise HTTPException(status_code=404, detail="Family not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/invitations/{token}", response_model=InvitationPreviewResponse)
def invitation_preview(token: str, service: Annotated[AuthService, Depends(get_auth_service)]):
    invitation = service.get_invitation(token)
    if invitation is None:
        raise HTTPException(status_code=404, detail="Invitation is invalid or expired")
    return InvitationPreviewResponse(
        family_name=invitation.family.name,
        intended_email=invitation.intended_email or "",
        expires_at=invitation.expires_at.isoformat(),
        role=invitation.role,
    )


@router.post("/invitations/{token}/accept", response_model=AccountResponse, status_code=status.HTTP_201_CREATED)
def accept_invitation(token: str, data: InvitationAcceptRequest, response: Response, service: Annotated[AuthService, Depends(get_auth_service)]):
    try:
        result = service.accept_invitation(token, data.display_name, data.password)
    except ValueError:
        raise HTTPException(status_code=409, detail="An account already exists for this email") from None
    if result is None:
        raise HTTPException(status_code=404, detail="Invitation is invalid or expired")
    context, session_value = result
    set_session_cookie(response, session_value)
    return account_response(context)
