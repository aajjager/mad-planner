import type { Account } from '../api/auth'

const en = {
  title: 'Achievements', badges: 'Badges', leaderboard: 'Leaderboard', all: 'All',
  added: 'Added', imported: 'Imported', cooked: 'Cooked', families: 'Families', members: 'Members',
  invalid: 'Achievements could not be loaded.', loading: 'Loading achievements…', retry: 'Try again',
  titleAll: { added: 'Recipes added', imported: 'Recipe imports', cooked: 'Recipes cooked' },
  activity: { added: 'recipes added', imported: 'recipes imported', cooked: 'recipes cooked' },
  progress: '{count} of {target}', locked: 'First badge', max: 'Top rank reached',
  next: 'Next: {rank}', earned: 'Badges earned', place: 'Place', family: 'Family',
  boardHelp: 'Families are ranked by the sum of recipes added, imported and cooked. Expand a family to see its members.',
  history: 'Older recipes with a known family count toward family totals. Personal progress starts with activity this version can attribute to you.',
  empty: 'Activity will appear here as families add, import and cook recipes.',
  markCooked: 'Mark as cooked', alreadyCooked: 'Marked as cooked', saving: 'Saving…',
  cookingError: 'Cooking could not be recorded. Try again.',
  newBadge: 'Achievement unlocked!', levelUp: 'Level up!', multiUnlock: 'Achievements unlocked!',
  celebrationBody: 'Your kitchen journey just got a little more legendary.',
  keepGoing: 'Keep cooking', viewAchievements: 'View achievements', rankLabel: 'Rank {rank}',
  tracks: 'Achievement', activityFilter: 'Activity', overall: 'Overall activity', overview: 'Overview',
  recipeTypes: 'Recipe types', cuisines: 'Cuisines', ingredients: 'Ingredients',
  ranksEarned: 'Ranks earned', nextGoal: 'Next milestone', viewBoard: 'View leaderboard',
  boardHelpTrack: 'Compare the number of qualifying recipes for this achievement.',
  boardHelpOverall: 'Total recipes added, imported and cooked.', noRank: 'Not ranked yet',
  yourPlace: 'You', yourFamily: 'Your family', noActivity: 'No qualifying activity yet.',
  rankShort: 'Rank', countLabel: 'Recipes', everyone: 'All members', close: 'Close',
  newLabel: 'New badge', upgradeLabel: 'Rank up',
  criteria: {
    dinner: 'Dinner', breakfast: 'Breakfast', lunch: 'Lunch', dessert: 'Dessert', beverages: 'Beverages',
    bread: 'Bread', soup: 'Soup', asian: 'Asian', american: 'American', spanish: 'Spanish',
    italian: 'Italian', mexican: 'Mexican', nordic: 'Nordic', indian: 'Indian', mediterranean: 'Mediterranean',
    french: 'French', rice: 'Rice', potatoes: 'Potatoes', pasta: 'Pasta', chicken: 'Chicken', fish: 'Fish', beans: 'Beans',
  },
  ranks: ['Kitchen Apprentice', 'Prep Cook', 'Line Cook', 'Station Chef', 'Sous Chef', 'Head Chef',
    'Executive Chef', 'Chef-Owner', 'Restaurateur', 'Michelin-Starred Chef'],
}

const da: typeof en = {
  title: 'Bedrifter', badges: 'Mærker', leaderboard: 'Rangliste', all: 'Alle',
  added: 'Tilføjet', imported: 'Importeret', cooked: 'Tilberedt', families: 'Familier', members: 'Medlemmer',
  invalid: 'Bedrifterne kunne ikke indlæses.', loading: 'Indlæser bedrifter…', retry: 'Prøv igen',
  titleAll: { added: 'Tilføjede opskrifter', imported: 'Opskriftsimport', cooked: 'Tilberedte opskrifter' },
  activity: { added: 'opskrifter tilføjet', imported: 'opskrifter importeret', cooked: 'opskrifter tilberedt' },
  progress: '{count} af {target}', locked: 'Første mærke', max: 'Højeste rang opnået',
  next: 'Næste: {rank}', earned: 'Optjente mærker', place: 'Placering', family: 'Familie',
  boardHelp: 'Familier rangeres efter summen af tilføjede, importerede og tilberedte opskrifter. Fold en familie ud for at se medlemmerne.',
  history: 'Ældre opskrifter med en kendt familie tæller med i familiens statistik. Personlige fremskridt begynder med aktivitet, der kan knyttes til dig i denne version.',
  empty: 'Aktiviteten vises her, når familier tilføjer, importerer og tilbereder opskrifter.',
  markCooked: 'Markér som tilberedt', alreadyCooked: 'Markeret som tilberedt', saving: 'Gemmer…',
  cookingError: 'Tilberedningen kunne ikke gemmes. Prøv igen.',
  newBadge: 'Ny bedrift!', levelUp: 'Ny rang!', multiUnlock: 'Nye bedrifter!',
  celebrationBody: 'Din køkkenrejse er blevet lidt mere legendarisk.',
  keepGoing: 'Fortsæt med at lave mad', viewAchievements: 'Se bedrifter', rankLabel: 'Rang {rank}',
  tracks: 'Bedrift', activityFilter: 'Aktivitet', overall: 'Samlet aktivitet', overview: 'Oversigt',
  recipeTypes: 'Opskriftstyper', cuisines: 'Køkkener', ingredients: 'Ingredienser',
  ranksEarned: 'Opnåede rangtrin', nextGoal: 'Næste milepæl', viewBoard: 'Se rangliste',
  boardHelpTrack: 'Sammenlign antallet af opskrifter, der tæller med til denne bedrift.',
  boardHelpOverall: 'Samlet antal tilføjede, importerede og tilberedte opskrifter.', noRank: 'Ikke rangeret endnu',
  yourPlace: 'Dig', yourFamily: 'Din familie', noActivity: 'Ingen kvalificerende aktivitet endnu.',
  rankShort: 'Rang', countLabel: 'Opskrifter', everyone: 'Alle medlemmer', close: 'Luk',
  newLabel: 'Nyt mærke', upgradeLabel: 'Ny rang',
  criteria: {
    dinner: 'Aftensmad', breakfast: 'Morgenmad', lunch: 'Frokost', dessert: 'Dessert', beverages: 'Drikkevarer',
    bread: 'Brød', soup: 'Suppe', asian: 'Asiatisk', american: 'Amerikansk', spanish: 'Spansk',
    italian: 'Italiensk', mexican: 'Mexicansk', nordic: 'Nordisk', indian: 'Indisk', mediterranean: 'Middelhavskøkken',
    french: 'Fransk', rice: 'Ris', potatoes: 'Kartofler', pasta: 'Pasta', chicken: 'Kylling', fish: 'Fisk', beans: 'Bønner',
  },
  ranks: ['Køkkenlærling', 'Køkkenmedhjælper', 'Kok', 'Partikok', 'Souschef', 'Køkkenchef',
    'Koncernkøkkenchef', 'Kok og ejer', 'Restauratør', 'Michelin-kok'],
}

const nl: typeof en = {
  title: 'Prestaties', badges: 'Badges', leaderboard: 'Ranglijst', all: 'Alles',
  added: 'Toegevoegd', imported: 'Geïmporteerd', cooked: 'Gekookt', families: 'Gezinnen', members: 'Leden',
  invalid: 'De prestaties konden niet worden geladen.', loading: 'Prestaties laden…', retry: 'Opnieuw proberen',
  titleAll: { added: 'Toegevoegde recepten', imported: 'Receptimport', cooked: 'Gekookte recepten' },
  activity: { added: 'recepten toegevoegd', imported: 'recepten geïmporteerd', cooked: 'recepten gekookt' },
  progress: '{count} van {target}', locked: 'Eerste badge', max: 'Hoogste rang bereikt',
  next: 'Volgende: {rank}', earned: 'Verdiende badges', place: 'Plaats', family: 'Gezin',
  boardHelp: 'Gezinnen worden gerangschikt op het totaal van toegevoegde, geïmporteerde en gekookte recepten. Open een gezin om de leden te zien.',
  history: 'Oudere recepten met een bekend gezin tellen mee voor dat gezin. Je persoonlijke voortgang begint bij activiteit die deze versie aan jou kan koppelen.',
  empty: 'Activiteit verschijnt hier zodra gezinnen recepten toevoegen, importeren en koken.',
  markCooked: 'Markeren als gekookt', alreadyCooked: 'Gemarkeerd als gekookt', saving: 'Opslaan…',
  cookingError: 'Koken kon niet worden geregistreerd. Probeer het opnieuw.',
  newBadge: 'Prestatie ontgrendeld!', levelUp: 'Nieuw niveau!', multiUnlock: 'Prestaties ontgrendeld!',
  celebrationBody: 'Je keukenavontuur is weer een stukje legendarischer geworden.',
  keepGoing: 'Blijf koken', viewAchievements: 'Bekijk prestaties', rankLabel: 'Rang {rank}',
  tracks: 'Prestatie', activityFilter: 'Activiteit', overall: 'Alle activiteiten', overview: 'Overzicht',
  recipeTypes: 'Recepttypen', cuisines: 'Keukens', ingredients: 'Ingrediënten',
  ranksEarned: 'Behaalde rangniveaus', nextGoal: 'Volgende mijlpaal', viewBoard: 'Bekijk ranglijst',
  boardHelpTrack: 'Vergelijk het aantal recepten dat meetelt voor deze prestatie.',
  boardHelpOverall: 'Totaal aantal toegevoegde, geïmporteerde en gekookte recepten.', noRank: 'Nog niet gerangschikt',
  yourPlace: 'Jij', yourFamily: 'Jouw gezin', noActivity: 'Nog geen kwalificerende activiteit.',
  rankShort: 'Rang', countLabel: 'Recepten', everyone: 'Alle leden', close: 'Sluiten',
  newLabel: 'Nieuwe badge', upgradeLabel: 'Hogere rang',
  criteria: {
    dinner: 'Avondeten', breakfast: 'Ontbijt', lunch: 'Lunch', dessert: 'Nagerecht', beverages: 'Dranken',
    bread: 'Brood', soup: 'Soep', asian: 'Aziatisch', american: 'Amerikaans', spanish: 'Spaans',
    italian: 'Italiaans', mexican: 'Mexicaans', nordic: 'Noords', indian: 'Indiaas', mediterranean: 'Mediterraan',
    french: 'Frans', rice: 'Rijst', potatoes: 'Aardappelen', pasta: 'Pasta', chicken: 'Kip', fish: 'Vis', beans: 'Bonen',
  },
  ranks: ['Keukenleerling', 'Voorbereidingskok', 'Kok', 'Chef de partie', 'Souschef', 'Chef-kok',
    'Executive chef', 'Chef-eigenaar', 'Restaurateur', 'Michelinchef'],
}

export const achievementCopy = (locale: Account['locale'] | undefined) => ({ en, da, nl })[locale ?? 'en']

export type AchievementCopy = ReturnType<typeof achievementCopy>

export function achievementLabel(t: AchievementCopy, kind: keyof AchievementCopy['titleAll'], criterion: string) {
  return criterion === 'all' ? t.titleAll[kind] : t.criteria[criterion as keyof AchievementCopy['criteria']] ?? criterion
}

export const achievementGroups = {
  overview: ['all'],
  recipeTypes: ['dinner', 'breakfast', 'lunch', 'dessert', 'beverages', 'bread', 'soup'],
  cuisines: ['asian', 'american', 'spanish', 'italian', 'mexican', 'nordic', 'indian', 'mediterranean', 'french'],
  ingredients: ['rice', 'potatoes', 'pasta', 'chicken', 'fish', 'beans'],
} as const
