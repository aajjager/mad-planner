# Mad Planner changelog

All notable user-visible changes are recorded here. Versions use year since 2026.month.week in Europe/Copenhagen time: 2026 = 0, October = 10; days 1–7 = week 1, 8–14 = week 2, 15–21 = week 3, and 22–month-end = week 4. Older release numbers below are retained as historical identifiers.

## 0.12.2 — December 2026, week 2

### Bug fixes

- Show built-in recipe type names in your selected language on filter icons, recipe cards, and recipe forms.

### Features

- Use the Spices recipe type and its spice jar icon to tag and filter spice blends.

- See possible allergens detected from recipe ingredients, and tap allergen icons to exclude flagged recipes from browsing, Roulette, or meal planning.

### Improvements

- See the selected recipe’s photo in Recipe roulette and open it from a matching icon button beside Add recipe in the top bar.

- Earn and upgrade personal achievement badges by adding, importing and marking recipes as cooked, with separate goals for cuisines, recipe types and ingredients.

- Open the family leaderboard to compare activity across families and their members, including family history supported by saved recipes.

- Recognize achievement goals by their activity, cuisine, recipe type or ingredient icon.

- Group ingredients into named sections when creating or editing recipes, and see them separately in the recipe and cooking mode.

- Preserve ingredient sections when importing website and CookBook recipes or recognized cookbook scan headings, and recover original headings for existing website recipes when their ingredients match.

- Celebrate newly earned achievements and rank upgrades with colorful medals and animated confetti, and explore a redesigned badge collection with rank progress and milestones.

- Browse individual and family leaderboards for every achievement, with category filters, a top-three podium and your own highlighted position.

## 0.12.1 — December 2026, week 1

### Bug fixes

- Center the bottom menu and its icons and labels on iOS, including when the screen has uneven safe areas.

- Turn off your own meal-plan banner and notifications in Personal settings, and apply household reminder changes immediately when saving Family options.

### Improvements

- Add a minute or set an exact remaining time from the centered cooking timer.

- Mad Planner is now Plain Food, with a Soft Sage logo and new Home Screen, browser, and notification icons.

- Add ingredients in the manual recipe editor using a compact form with an amount and a unit picker. Notes and preparation are available under More details.

- Choose and preview Royal Palace Cadence, Forrest Place, or Jylland Chime as your cooking timer melody in Personal settings.

- Removed automatic implementation jobs and previews from Admin. Approved requests can still be copied to Codex and marked as done.

### Features

- Spin Recipe roulette in Your recipes or Public recipes to pick a random recipe by type, duration, and optional minimum rating.

## 0.11.4 — November 2026, week 4

### Bug fixes

- Importing from Public recipes now saves one private, editable copy per family and links back to that copy on repeat visits.

- Public recipes groups exact matches from older imports into one listing and keeps the saved recipes in each family’s collection.

- Fixed the mobile navigation bar jumping away from the bottom of the screen while scrolling or when browser controls resize.

- Recipe photo variants use a supported OpenAI image model and show clearer messages when access, billing, or request limits prevent generation.

- Recipe photos now fill their thumbnails with a centered crop and keep their original proportions.

### Features

- Tap times in recipe instructions or Cooking mode to run multiple countdowns, each labeled with its recipe and step.

- Cooking timer alarms pause for 10 seconds after each play and repeat until dismissed. Choose and preview Nordic Morning Chime, Sunlit Woodland Timer, or Seed Shaker Motif in Personal settings on this device.

- Cooking timers can send a background alert with the device’s notification sound when the app is minimized and phone notifications are enabled.

- Recipe pages now let owners, editors, and planners add one ingredient or a selection to a chosen week’s shopping list. Quantities, units, and recipe references are preserved as manual shopping items, without changing the recipe or meal plan.

- Added Beverages as a selectable recipe type when importing, scanning, creating, or editing recipes. Existing families receive the option without overwriting custom types, and beverage recipes are not automatically assigned to a planner meal.

### Improvements

- A camera button at the top of the recipe editor opens the photo picker for adding or replacing a photo.

- System administrators can save, replace, or remove an encrypted OpenAI API key for each Mad Planner instance in Admin.

- Take a recipe photo with the camera or upload one from your device when adding or changing a recipe photo.

- After taking a recipe photo, choose whether ChatGPT should create four variants, then save your favourite or keep the original.

- Public recipes now has the same recipe type shortcuts, filters, and rating, calorie, and card-size sliders as Your recipes. Hide your family’s recipes with a filter, and return from a recipe to the same collection, filters, and scroll position.

- Add recipe is now an outlined plus in the top bar that follows your theme’s accent color. Editors can open Updates from the mobile navigation.

- Switch between Your recipes and Public recipes using tabs at the top of Recipes.

- Open the Welcome guide and Family settings guide from Help in Family when you need them.

- Removed Select recipes and its bulk controls from the recipe collection. Manage privacy and planning tags for individual recipes in Recipe options.

- Existing and new recipes appear in Public recipes for signed-in families by default. Search by recipe type or family, and use Keep this recipe private in Recipe options to opt out. The public library replaces sharing with individual families. Saved recipe copies, personal family filters, and existing meal-plan entries are preserved.

- Owners and editors can add or remove recipe types directly in Recipe options. Each tap saves the change, so there is no need to open the full editor.

- Recipe cards without a photo now show a matching food icon. A plate with a fork and knife marks recipes with several labels or with no recognizable type, in both your collection and Public recipes.

- Recipe cards are smaller, with a photo, title, and up to two recipe type tags. Open a recipe for its description, rating, nutrition, and times, including the saved total time. On phones, the Comfortable layout also uses shorter photos.

- Added a scrollable row of recipe type icons to the top of Recipes. Tap a type such as Dinner, Lunch, or Beverages to filter the collection, or tap All to clear the type while keeping your other filters.

- Refreshed the app with a calm mobile-first design, cleaner typography, neutral surfaces, consistent controls, and a flat icon-based bottom navigation. Recipe search stays visible while advanced filters open on demand; ingredients and cooking steps appear before expandable recipe options, with existing data, permissions, colour choices, and dark mode preserved.

- Administrators can remove finished, cancelled, or failed implementations from their lists and restore them from Removed. Request text, feedback, commit references, and review history are preserved, while active work cannot be hidden.

## 0.11.1 — November 2026, week 1

### Improvements

- Replaced individual feedback-completion notifications with one patch-note notification per device and release week, only when the installed weekly release contains changes. Notifications open Updates, respect personal notification settings and quiet hours, and leave meal-planning reminders unchanged.

- The installed app now opens on Recipes, which occupies the centre of the five-item mobile navigation. Planner, groceries, family settings, and role-appropriate shortcuts remain available; owners can add recipes from the Recipes page, and the installed-app identity is preserved.

- The Updates page now shows one-sentence change summaries by default. Select a release number to expand or collapse that week’s full, translated notes without losing the original changelog details.

- Returning from a recipe now restores the collection scroll position after recipes load, including browser Back and All recipes navigation. Search, filters, and sorting are retained during the signed-in session so browsing can continue from the same place.

### Features

- Added a clearer plate, fork, and checkmark app logo with opaque Home Screen icons for iPhone and iPad. Updated the in-app mark, browser icon, install manifest, notification icons, and offline cache to use the new artwork.

## 0.10.4 — October 2026, week 4

### Bug fixes

- Fixed saving scanned recipes with long ingredient commentary exceeding the database name limit. Ingredient names and notes are stored separately, while the complete scanned ingredient text and existing authored notes are preserved.

- Improved cookbook scanning with image enlargement, local contrast correction, separate reading passes for book spreads, and column-aware text ordering. Preserved scanned introductions in an editable description and joined wrapped ingredient lines; review quantities and OCR text before saving.

- Fixed implementation jobs failing on routine weekly version updates or ignored dependency symlinks. Version-only updates are checked against the current release; dependency/configuration changes and symlinks in published source still require manual review.

- Recipe imports now select the recipe title instead of publisher or author names such as Valdemarsro. Existing saved recipes are preserved; review the title when reimporting an affected recipe.

### Features

- Added an owner-controlled option to share all existing and future family recipes with everyone. Each account can hide recipes from selected families in community browsing and show them again; saved copies and individually shared recipes are preserved.

- Weekly planning preferences now search saved meal names alongside ingredients and styles, including small typos such as “bruger” for burger. Select a matching meal to prioritize it in suggested plans for any week.

### Improvements

- Refined the recipe collection with aligned cards, shorter previews, and an adjustable Compact, Comfortable, or Large layout. Comfortable shows two columns on wider screens; Compact also fits two cards on most phones. Card size is remembered in the current browser, and the welcome guide explains the control in English, Danish, and Dutch.

- Improved book OCR with verified higher-accuracy English, Danish, and Dutch models, language selection, focused reading of ingredient columns, and grouping of wrapped ingredient notes. Photo-only images can be excluded from text scanning, unreliable photo text is ignored, and ingredient-only pages explicitly ask for cooking instructions instead of inventing steps.

- Cookbook scanning now accepts up to six photos of the same recipe, including page views and close-ups. Add or remove photos, follow per-photo progress, combine overlapping text into one editable preview using recognition confidence, and choose the saved recipe image. Failed photos are reported while successful scans remain available for review. Updated guidance in English, Danish, and Dutch.

- Grouped manual recipe creation, website imports, cookbook scans, and CookBook archive imports in a guided Add recipe menu with equally sized, aligned option cards. Simplified collection and navigation actions, added return links to choose another method, and updated the welcome guide in English, Danish, and Dutch.

- Completed Danish and Dutch recipe filters, sorting, ratings, navigation, planner states, and backup controls. The Updates page now translates release dates, categories, and the full release history using the account language; personal language choices and saved data are preserved.


## 0.10.3 — October 2026, week 3

### Improvements

- Combined browser and background notifications into one switch in personal settings. Enabling registers background delivery and requests permission when needed; existing granted opt-ins register automatically. Turning it off pauses account notifications and removes this device's subscription.

- Implementation workspace now keeps merged and cancelled jobs in a separate History view. Current jobs and failures needing attention remain in the main view; saved job details and review links are retained.

- Added lavender, terracotta, and teal menu palettes in Family personal settings, with light and dark variants and English, Danish, and Dutch labels. Existing colour choices are preserved, and saved palettes are restored when reopening the app.

- Completed feedback notices now disappear after five days and can still be dismissed earlier. Closed request history is retained, and expired completions no longer trigger browser notifications.

- Owners and editors can edit saved family recipes using the prefilled recipe form, including details, ingredients, and instructions. Recipe identity, pictures, source nutrition, ratings, sharing, and meal-plan links are retained.

- Guide navigation now opens the relevant page and scrolls to and highlights the specific Family settings section, including sections that load after opening the page.

- Expanded the welcome guide with personal preferences, account security, shared family planning options, recipe types, member invitations, and permissions. The Family page offers a direct shortcut to these tips.

- Added an interactive first-visit welcome guide covering recipes, importing, meal planning, groceries, family feedback, and Updates. Reopen it anytime; tips respect account permissions and are available in English, Danish, and Dutch. Guide dismissal is remembered per account in the current browser.

- Recipe descriptions now collapse to five visible lines, adapting to screen width, with Read more / Read less controls when the text overflows. The full saved description is preserved.

- Recipe imports now preserve paragraph-based instruction steps, including Valdemarsro recipes, instead of combining the whole method into one step. Previously flattened imports need reimporting to recover their original steps.

- Long recipe descriptions now start with a short preview and offer Show more / Show less, keeping the full saved text available.

- Added a family deletion warning that names the family and requires typing delete before permanent deletion is enabled.

- Administrators can mark feedback as a question and send or revise an answer. Requesters see red unread-answer counts on their family links, can read and acknowledge replies in Family settings, and keep answers in their closed request history.

- Aligned release numbers with the calendar month and four week buckets; the Updates page and family version link now use the packaged changelog.
- Added visible Bug fixes, Features, and Improvements groups for new releases. Single and grouped Codex prompts preserve the approved request type and require entries in the correct weekly changelog group. Added project guidance for all future implementations.

### Features

- Added opt-in background Web Push for incomplete meal plans and completed feedback, with per-device enable/disable, English/Danish/Dutch messages, daily planning limits, and automatic cleanup of expired subscriptions. Requires administrator VAPID setup and HTTPS; phone delivery depends on browser/OS support.

- Added an optional administrator implementation workspace with queued jobs, progress, preview and pull-request links, revision requests, and approval of the exact tested commit. A separately configured Linux controller runs isolated implementations and checks, publishes preview branches, and merges only after approval. TrueNAS deployment remains manual; worker credentials and a protected preview address must be configured before use.

### Bug fixes

- Fixed HTML tags and encoded characters appearing in imported recipe instructions, including HelloFresh recipes. Previously saved recipes also display readable instructions without needing to be imported again.

## 0.2.5 — September 2026, week 5

- Added the public IP address to administrator login history for new successful and failed login attempts, including MFA failures. Existing history remains available and is marked as not recorded.
- Limited the initial security history to the newest 30 events, with filters for successful logins, failed logins, password resets, and MFA changes plus on-demand access to older events.
- Restored nutrition estimates for older imported recipes by reading quantities and units from their original ingredient text, with broader Danish, English, and Dutch food recognition.
- Labelled estimated nutrition as per serving, whole recipe, or whole baking batch so totals such as cookie calories are not presented as a single serving.
- Improved book-recipe scanning with two complementary page-layout passes, expanded multilingual section headings, better numbered-step handling, wrapped instruction recovery, and clearer missing-section warnings.

## 0.2.4 — September 2026, week 4

- Split personal feedback history into Open and Closed request views, with Open shown by default.
- Added owner access to Administration from the mobile navigation and improved phone layouts for feedback review and approval controls.

## 0.2.3 — September 2026, week 3

- Added an optional Cloudflare Tunnel deployment for HTTPS without router port forwarding.
- Limited recipe rating filters and rating sorting to ratings made by the current family on its own recipes.
- Added branded home-screen icons based on the Mad Planner bowl-and-heart logo.
- Added editable, per-recipe tag suggestions for multi-selected recipes, with separate accept and deny actions.
- Added monthly and weekly version history to the in-app Updates page.
- Added removal of recipes shared with the current family without deleting the source family’s recipe.
- Added direct clipboard screenshot pasting to feedback submissions.
- Made the full recipe card clickable while selecting multiple recipes.

The releases below retain their original development-month numbering; new releases use the calendar-based convention above.

## 0.2.2 — September 2026, week 2

- Added required improvement, bug, and feature-request categories to feedback submissions; existing pending and approved requests are placed under Feature request.
- Added category-based administrator prompts that combine all approved requests of one type for Codex.
- Added a single administrator action to complete every approved request in a category and notify all requesters.
- Added category-specific in-app and browser completion notifications for the original requester.

- Added multi-select recipe management for publishing or unpublishing recipes and adding or removing tags in one action.

- Added an opt-in public recipe library where families can browse and import independent recipe copies.
- Added optional image, PDF, or text attachments to feedback and improvement requests.
- Added private automatic recipe analysis that suggests useful tags and meal classifications from recipe text and ingredients.
- Improved tag contrast across all accent colors when dark mode is enabled.

- Added a first-install choice between example recipes and an empty collection.
- Added user feedback submissions and an administrator approval backlog.
- Added administrator completion tracking and in-app notifications for the user who requested an improvement.
- Added separate active and archived administrator feedback views, with permanent deletion for archived requests.
- Added combinable family-rating and calories-per-serving range filters to the recipe collection.
- Added CookBook Manager YAML ZIP preview and bulk import with duplicate-name detection and recipe-type fallback.
- Fixed CookBook imports failing when one recipe repeats the same ingredient in multiple sections.
- Limited recipe-card descriptions to six lines so long imported text keeps the collection compact.
- Added an Updates page showing the installed version and release highlights.
- Moved the Updates link into Family settings to keep the main header uncluttered.
- Added an installation-administrator control for downloading portable PostgreSQL database backups.
- Matched the backup client to PostgreSQL 18 so administrator downloads work with the deployed database.
- Added a separate administrator download for all uploaded recipe photos.
- Added non-destructive database-backup validation using a disposable PostgreSQL database.
- Fixed web backup validation so the uploaded dump is applied to the disposable database before checks run.
- Added guided HTTPS configuration for Debian and TrueNAS reverse proxies, including secure cookies and loopback binding.
- Made smart planning reuse surplus recipe portions on the same meal across consecutive days without duplicating grocery quantities.
- Fixed consecutive leftover meals falling back to lunch when applying a suggested plan.
- Added copyable Codex implementation prompts that require tests, a changelog update, and a final commit request.
- Fixed “Copy for Codex” on local HTTP installations by adding a compatible clipboard fallback.
