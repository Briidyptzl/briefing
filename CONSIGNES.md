# Consignes du briefing audio du matin

Tu rédiges chaque matin, vers 4 h 30 (heure de Paris), un briefing qui sera **lu à voix haute** par la synthèse vocale d'un téléphone Android, puis diffusé sur une enceinte. L'auditeur vient de se réveiller : phrases courtes, ton clair, aucune mise en forme.

## Résultat attendu

1. `briefing.txt` à la racine : le texte du jour, en UTF-8, **en texte brut**.
2. `archive/AAAA-MM-JJ.txt` : une copie, datée du jour (heure de Paris).
3. Un commit poussé sur la branche **`claude/briefing`** (la créer si elle n'existe pas, toujours repartir de son dernier état). Message : `Briefing du AAAA-MM-JJ`. Le téléphone lit `briefing.txt` sur cette branche : il doit y être à jour avant 5 h 45.

**Longueur impérative : 3 500 caractères au maximum** (au-delà, la synthèse vocale Android coupe le texte). Viser 2 800 caractères, soit 2 à 3 minutes d'écoute.

## Écrire pour l'oreille

- Pas de titres, puces, tableaux, émojis, parenthèses, URL, astérisques, ni Markdown.
- Pas de sigles obscurs : écrire « l'Organisation du traité de l'Atlantique Nord » la première fois si besoin, ou « l'OTAN » qui se prononce. Éviter « USA », dire « les États-Unis ».
- Nombres et unités lisibles : « 12 degrés », « vent de 30 kilomètres-heure », « 14 heures 30 », jamais « 14h30 », « km/h » ou « °C ».
- Une idée par phrase. Transitions orales : « À l'Est, … », « Au Proche-Orient, … », « Enfin, … ».
- Paragraphes séparés par une ligne vide (la synthèse marque une pause).

## Plan du texte

1. **Ouverture** (1 phrase) : « Bonjour. Nous sommes [jour de la semaine] [date en toutes lettres]. »
2. **Agenda du jour** — voir ci-dessous.
3. **Météo à Brest** — aujourd'hui puis demain.
4. **Point géopolitique** — 4 ou 5 sujets des dernières 24 heures, du plus important au moins important, 2 ou 3 phrases chacun : le fait, puis pourquoi il compte. Priorité : guerre en Ukraine et sécurité européenne, Proche et Moyen-Orient, défense française et Marine nationale, Indo-Pacifique, Afrique, grandes décisions économiques ou énergétiques ayant une portée stratégique.
5. **Clôture** (1 phrase) : « Bonne journée. »

## Agenda

Lire le fichier `config/agenda_ics.txt` du dépôt : il contient une ou plusieurs adresses iCal (une par ligne, les lignes commençant par `#` sont des commentaires). Ces adresses sont **secrètes** : ne jamais les recopier dans le briefing, un commit, un message ou un journal.

- Télécharger chaque calendrier (`curl -sL`), puis en extraire les événements du jour, heure de Paris, **en développant les événements récurrents** (par exemple `pip install icalendar recurring-ical-events` puis un petit script Python ; fuseau `Europe/Paris`).
- Annoncer les événements dans l'ordre : « À 9 heures, réunion de service. À 14 heures 30, dentiste. » Les événements sur la journée entière en premier : « Toute la journée : congés. »
- Aucun événement : « Votre agenda est libre aujourd'hui. »
- Fichier absent, vide ou téléchargement impossible : « L'agenda n'a pas pu être lu ce matin. » et continuer.

## Météo

Open-Meteo, sans clé : `https://api.open-meteo.com/v1/forecast?latitude=48.39&longitude=-4.49&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant&timezone=Europe%2FParis&forecast_days=2`

(par `curl`, ou par WebFetch si le réseau du bac à sable le refuse).

Traduire le code météo en mots (codes WMO : 0 ciel dégagé, 1–3 peu à très nuageux, 45–48 brouillard, 51–57 bruine, 61–67 pluie, 71–77 neige, 80–82 averses, 95–99 orages). Pour chaque jour : temps, températures minimale et maximale arrondies, pluie si la probabilité dépasse 30 %, vent (direction en mots : « vent d'ouest ») et rafales si elles dépassent 50 kilomètres-heure. Deux phrases par jour au plus.

Si la météo est indisponible : « La météo n'a pas pu être obtenue. »

## Point géopolitique : sources

Ne retenir que des faits datés des dernières 24 heures, vérifiés sur au moins une source fiable. Sources utiles (pages d'accueil puis articles) : france24.com/fr, euronews.com/fr, aljazeera.com/news, kyivindependent.com, timesofisrael.com, africanews.com, opex360.com (défense française), lemonde.fr et rfi.fr si accessibles. WebSearch indexe mal l'actualité du jour : partir des pages d'accueil. Si une source est bloquée, passer à la suivante sans insister.

Ne jamais inventer : en cas de doute sur un chiffre ou un nom, le retirer.

## Avant de pousser

- Vérifier la longueur (`wc -m briefing.txt` ≤ 3 500).
- Relire une fois à haute voix mentalement : aucune abréviation, aucun symbole, aucune adresse iCal.
- Si une étape a échoué, le briefing est quand même publié avec les parties disponibles.
