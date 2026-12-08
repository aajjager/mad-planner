import re
import unicodedata
from collections.abc import Iterable

from madplanner.models.recipe import RecipeIngredient
from madplanner.schemas.allergens import Allergen


# The 14 Annex II groups are used as ingredient hints. These patterns cover
# common English, Danish and Dutch terms, including likely compound ingredients.
_TERMS = {
    Allergen.GLUTEN: (
        r"gluten|wheats?|rye|barley|oats?|oatmeal|spelt|kamut|khorasan|bulgur|couscous|semolina|seitan|farro|"
        r"flour|bread(?:crumbs?)?|pasta|noodles?|panko|tortillas?|sourdough|soy sauce|soya sauce|sojasovs|"
        r"sojasauce|sojasaus|ketjap|hvede(?:mel|brød|kerner)?|rug(?:brød|mel)?|byg(?:mel)?|havre(?:gryn|mel|"
        r"mælk|drik)?|speltmel|mel|brød|rasp|nudler|tarwe(?:meel|bloem|zemelen)?|rogge(?:meel|brood)?|"
        r"gerst(?:emout)?|haver(?:mout|meel|melk|drank)?|speltmeel|bloem|brood(?:kruim)?|paneermeel|noedels"
    ),
    Allergen.MILK: (
        r"milk|dairy|lactose|butter|buttermilk|cream|yogh?urt|cheese|whey|casein(?:ate)?|ghee|sour cream|"
        r"cr[eè]me fra[iî]che|cremefraiche|parmesan|mozzarella|ricotta|mascarpone|feta|cheddar|halloumi|skyr|"
        r"m[æa]lk|smør|fløde|kærnemælk|piskefløde|mælkepulver|ost|valle|kasein|laktose|melk(?:poeder)?|boter|"
        r"room|slagroom|karnemelk|kaas|wei|caseïne|kwark"
    ),
    Allergen.NUTS: (
        r"tree nuts?|mixed nuts?|nuts|almonds?|hazelnuts?|walnuts?|cashews?|pecans?|pistachios?|macadamias?|"
        r"brazil nuts?|marzipan|praline|nødder|nød|mandel(?:mel|mælk)?|mandler|hasselnød(?:der)?|valnød(?:der)?|"
        r"cashewnød(?:der)?|pekannød(?:der)?|pecannød(?:der)?|pistacie(?:nød(?:der)?)?|paranød(?:der)?|"
        r"macadamianød(?:der)?|marcipan|noten|amandel(?:en|meel|melk)?|hazelno(?:ot|ten)|walno(?:ot|ten)|"
        r"cashewno(?:ot|ten)|pecanno(?:ot|ten)|pistache(?:noten)?|parano(?:ot|ten)|macadamiano(?:ot|ten)|"
        r"marsepein"
    ),
    Allergen.PEANUTS: (
        r"peanuts?|groundnuts?|arachis|jordnød(?:der)?|jordnøddesmør|jordnøddeolie|pinda(?:s|kaas|olie)?|"
        r"arachide(?:olie|noten)?"
    ),
    Allergen.EGGS: (
        r"eggs?|egg whites?|egg yolks?|albumen|mayonnaise|mayo|meringues?|ægg?(?:et|ene|ehvide(?:r)?|"
        r"eblomme(?:r)?)?|mayon[naæ]ise|marengs|ei(?:eren|erdooier|dooiers?)?|eigeel|eipoeder"
    ),
    Allergen.SOY: (
        r"soy(?:a|beans?)?|tofu|tempeh|edamame|miso|tamari|soja(?:bønner?|sovs|sauce|saus|mælk|melk|drik|meel|"
        r"lecithine?|olie)?|sojabonen|sojaboon|soylecithin|ketjap"
    ),
    Allergen.SESAME: r"sesame(?: seeds?| oil)?|tahini|tahin|tahina|sesam(?:frø|olie|zaad|zaadjes)?",
    Allergen.FISH: (
        r"fish|salmon|tuna|cod|haddock|trout|anchov(?:y|ies)|sardines?|mackerel|herring|tilapia|bonito|"
        r"worcestershire(?: sauce)?|fisk(?:esauce|efond)?|laks|tun|torsk|ørred|ansjos(?:er)?|sardin(?:er)?|"
        r"makrel|sild|vis(?:saus|bouillon)?|zalm|tonijn|kabeljauw|forel|ansjovis|sardientjes|makreel|haring"
    ),
    Allergen.CRUSTACEANS: (
        r"crustaceans?|shellfish|shrimp(?:s)?|prawns?|crabs?|lobsters?|crayfish|crawfish|krill|krebsdyr|rejer?|"
        r"krabb(?:e|er)|hummer(?:e)?|krebs|jomfruhummer|schaaldieren|garnalen|garnaal|krab(?:ben)?|"
        r"kreeft(?:en)?|rivierkreeft"
    ),
    Allergen.MOLLUSCS: (
        r"mollus[ck]s?|clams?|mussels?|oysters?|squids?|calamari|octopus|scallops?|cockles?|abalone|snails?|"
        r"bløddyr|musling(?:er)?|østers|blæksprutte(?:r)?|kammusling(?:er)?|snegle|weekdieren|mossel(?:en)?|"
        r"oester(?:s|saus)?|inktvis|kokkel(?:s)?|sint jakobsschelpen|slakken"
    ),
    Allergen.CELERY: (
        r"celery|celeriac|selleri|bladselleri|knoldselleri|sellerisalt|selderij|bleekselderij|knolselderij|"
        r"selderijzout"
    ),
    Allergen.MUSTARD: r"mustard|dijon|sennep(?:sfrø|spulver)?|mosterd(?:zaad|poeder)?",
    Allergen.LUPIN: r"lupin(?:e|s|es|i)?|lupin(?:mel|frø|meel|ebloem|ebonen)|lupinebonen",
    Allergen.SULPHITES: (
        r"sulphites?|sulfites?|sulphur dioxide|sulfur dioxide|(?:bi|meta)?sulphite|(?:bi|meta)?sulfite|"
        r"sulfit(?:ter)?|svovldioxid|sulfiet(?:en)?|zwaveldioxide|e ?22[0-8]|wine|rødvin|hvidvin|wijn"
    ),
}
_PATTERNS = {allergen: re.compile(rf"\b(?:{terms})\b") for allergen, terms in _TERMS.items()}
_SEPARATORS = re.compile(r"[^\w]+")
# Suppress the ambiguous word only within a named substitute. Other ingredients
# on the line still count, including e.g. butter in "coconut milk and butter".
_SUBSTITUTES = re.compile(
    r"\b(?:(?P<plant>almond|soy|soya|oat|rice|coconut|cashew|hemp|pea) (?:milk|cream|yogh?urt)"
    r"|(?P<nut>peanut|almond|cashew) butter"
    r"|(?P<starch>rice|corn|maize|chickpea|potato|tapioca|coconut|almond|cassava|buckwheat) flour"
    r"|(?:gluten free|glutenfri|glutenvrij) (?:flour|bread(?:crumbs?)?|pasta|noodles?|mel|brød|rasp|nudler|bloem|brood|paneermeel|noedels)"
    r"|cocoa butter|cacao butter|butter beans?|cream of tartar|corn starch|cornstarch)\b"
)


def _normalize(value: str) -> str:
    return _SEPARATORS.sub(" ", unicodedata.normalize("NFKC", value).casefold())


def detect_allergens(ingredients: Iterable[RecipeIngredient]) -> list[Allergen]:
    matches: set[Allergen] = set()
    for item in ingredients:
        fields = (item.raw_text, item.ingredient.name if item.ingredient else None, item.preparation, item.notes)
        for field in filter(None, fields):
            text = _SUBSTITUTES.sub(lambda match: match.group("plant") or match.group("nut") or match.group("starch") or " ", _normalize(field))
            matches.update(allergen for allergen, pattern in _PATTERNS.items() if pattern.search(text))
    return [allergen for allergen in Allergen if allergen in matches]
