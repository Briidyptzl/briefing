# Consignes du briefing audio du matin

Tu rédiges chaque matin, vers 4 h 30 (heure de Paris), un briefing qui sera **lu à voix haute** par une voix de synthèse, sur une enceinte Echo ou sur un téléphone. L'auditeur vient de se réveiller : phrases courtes, ton clair, aucune mise en forme.

## Résultat attendu

1. `briefing.txt` à la racine : le texte du jour, en UTF-8, **en texte brut**.
2. `archive/AAAA-MM-JJ.txt` : une copie, datée du jour (heure de Paris).
3. `briefing.mp3` et `audio.json` à la racine : le texte enregistré avec la voix de Pierre (section « Enregistrement audio »).
4. Un commit poussé sur la branche **`claude/briefing`** (la créer si elle n'existe pas, toujours repartir de son dernier état), avec ces quatre fichiers. Message : `Briefing du AAAA-MM-JJ`. L'Echo et le téléphone lisent ces fichiers sur cette branche : ils doivent y être à jour avant 5 h 45.

**Longueur impérative : 3 500 caractères au maximum** (au-delà, la synthèse vocale Android coupe le texte). Viser 2 800 caractères, soit 2 à 3 minutes d'écoute.

## Écrire pour l'oreille

- Pas de titres, puces, tableaux, émojis, parenthèses, URL, astérisques, ni Markdown.
- Pas de sigles obscurs : écrire « l'Organisation du traité de l'Atlantique Nord » la première fois si besoin, ou « l'OTAN » qui se prononce. Éviter « USA », dire « les États-Unis ».
- Nombres et unités lisibles : « 12 degrés », « vent de 30 kilomètres-heure », « 14 heures 30 », jamais « 14h30 », « km/h » ou « °C ».
- Une idée par phrase. Transitions orales : « À l'Est, … », « Au Proche-Orient, … », « Enfin, … ».
- Paragraphes séparés par une ligne vide (la synthèse marque une pause).

## Plan du texte

L'Echo ou le téléphone dit lui-même « Bonjour » et lit l'agenda du jour (stocké sur le téléphone) **avant** ce texte : ne pas saluer, ne pas parler d'agenda.

1. **Ouverture** (1 phrase) : « Nous sommes [jour de la semaine] [date en toutes lettres]. »
2. **Météo à Brest** — aujourd'hui puis demain.
3. **Point géopolitique** — 4 ou 5 sujets des dernières 24 heures, du plus important au moins important, 2 ou 3 phrases chacun : le fait, puis pourquoi il compte. Priorité : guerre en Ukraine et sécurité européenne, Proche et Moyen-Orient, défense française et Marine nationale, Indo-Pacifique, Afrique, grandes décisions économiques ou énergétiques ayant une portée stratégique.
4. **Clôture** (1 phrase) : « Bonne journée. »

## Météo

Open-Meteo, sans clé : `https://api.open-meteo.com/v1/forecast?latitude=48.39&longitude=-4.49&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant&timezone=Europe%2FParis&forecast_days=2`

(par `curl`, ou par WebFetch si le réseau du bac à sable le refuse).

Traduire le code météo en mots (codes WMO : 0 ciel dégagé, 1–3 peu à très nuageux, 45–48 brouillard, 51–57 bruine, 61–67 pluie, 71–77 neige, 80–82 averses, 95–99 orages). Pour chaque jour : temps, températures minimale et maximale arrondies, pluie si la probabilité dépasse 30 %, vent (direction en mots : « vent d'ouest ») et rafales si elles dépassent 50 kilomètres-heure. Deux phrases par jour au plus.

Si la météo est indisponible : « La météo n'a pas pu être obtenue. »

## Point géopolitique : sources

Ne retenir que des faits datés des dernières 24 heures, vérifiés sur au moins une source fiable. Sources utiles (pages d'accueil puis articles) : france24.com/fr, euronews.com/fr, aljazeera.com/news, kyivindependent.com, timesofisrael.com, africanews.com, opex360.com (défense française), lemonde.fr et rfi.fr si accessibles. WebSearch indexe mal l'actualité du jour : partir des pages d'accueil. Si une source est bloquée, passer à la suivante sans insister.

Ne jamais inventer : en cas de doute sur un chiffre ou un nom, le retirer.

## Enregistrement audio

Une fois `briefing.txt` relu et définitif (l'audio est lié au texte exact : toute modification après l'enregistrement le rend inutilisable), lancer depuis la racine du dépôt :

```
git show origin/main:outils/audio.sh > /tmp/audio.sh && bash /tmp/audio.sh briefing.txt
```

Le script installe Piper (synthèse vocale libre), télécharge la voix, puis écrit `briefing.mp3` et `audio.json`. Compter une minute. Il affiche la durée obtenue.

Si le script échoue (réseau, installation) : publier quand même le texte, sans `briefing.mp3` ni `audio.json` du jour, et le signaler dans le compte rendu final. L'Echo et le téléphone liront alors le texte avec leur propre voix.

## Avant de pousser

- Vérifier la longueur (`wc -m briefing.txt` ≤ 3 500).
- Relire une fois à haute voix mentalement : aucune abréviation, aucun symbole.
- Vérifier que `audio.json` vient d'être écrit (sa durée est affichée par le script).
- Si une étape a échoué, le briefing est quand même publié avec les parties disponibles.
