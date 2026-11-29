# Réveil Spotify puis briefing lu par l'Echo

Aucun téléphone ni Bluetooth : une skill Alexa privée, **« point de brest »**, lit `briefing.txt` sur GitHub. Une routine programmée à heure fixe joue Spotify, puis lance la skill.

**Pourquoi pas « briefing du matin » ?** « Briefing » est réservé par Alexa : « ouvre briefing du matin » lance son flash info (franceinfo) au lieu de la skill. Éviter aussi « info », « journal », « actualités ».

**Pourquoi pas une alarme ?** Le déclencheur « Alarme arrêtée » ne part pas si l'alarme est mise en répétition (tape sur le dessus de l'Echo), arrêtée depuis l'application ou laissée s'éteindre seule. Et une alarme « avec Spotify » se rabat sur une sonnerie par défaut quand Spotify ne répond pas à temps. La routine à heure fixe évite ces deux problèmes.

## 1. Rendre le dépôt public (une fois)

github.com/Briidyptzl/briefing > **Settings** > tout en bas, **Danger Zone** > **Change visibility** > **Change to public** > cocher « I want to make this repository public » > **Make this repository public** (GitHub peut demander une confirmation).

Le dépôt ne contient que les consignes et les briefings (météo, actualité) : rien de personnel.

## 2. Créer la skill (une fois)

Sur **developer.amazon.com/alexa/console/ask**, connecté avec le même compte Amazon que l'Echo :

1. **Create Skill** (Créer une skill).
2. **Name** : `Point de Brest` ; **Primary locale** : **French (FR)** ; **Next**.
3. **Type of experience** : *Other* ; **Model** : **Custom** ; **Hosting** : **Alexa-hosted (Python)** ; **Next**.
4. **Template** : **Start from Scratch** ; **Next** puis **Create Skill**. Attendre une minute que la skill soit créée.
5. Onglet **Build** > **Invocations** > **Skill Invocation Name** : `point de brest` > **Save**.
   *(Ou : Interaction Model > JSON Editor, coller le contenu de `skill/modele_interaction.json`, Save.)*
6. **Build skill** (bouton en haut) et attendre « Build successful ».
7. Onglet **Code** : ouvrir `lambda/lambda_function.py`, **tout remplacer** par le contenu de `skill/lambda_function.py` du dépôt, puis **Save** et **Deploy**.
8. Onglet **Test** : en haut, passer « Skill testing is enabled in » de *Off* à **Development**. Taper `ouvre point de brest` : le briefing doit s'afficher et être lu.

La skill reste en mode développement : elle n'est utilisable que sur votre compte, sans publication.

**Skill déjà créée sous le nom « briefing du matin »** : refaire seulement les étapes 5, 6 et 8 avec `point de brest`.

## 3. Spotify, service musical par défaut (une fois)

Application Alexa > **Plus** > **Paramètres** > **Musique et podcasts** :

1. **Associer un nouveau service** > **Spotify** > se connecter au compte Spotify.
2. **Services par défaut** > Musique : **Spotify**.

Essai : « Alexa, mets ma playlist [nom] sur Spotify ». Avec un compte Spotify gratuit, Alexa peut jouer la playlist en aléatoire.

## 4. La routine de réveil (une fois)

Application Alexa > **Plus** > **Routines** > **+** :

1. **Nom** : `Réveil`.
2. **Quand ceci se produit** : **Programmer** > **À une heure précise** > 6 h 20 > choisir les jours (par exemple du lundi au vendredi).
3. **Ajouter une action** : **Appareils** > **Volume** de l'Echo Dot (par exemple 4), pour ne pas réveiller trop fort.
4. **Ajouter une action** : **Musique et podcasts** > taper le nom de la playlist > **Depuis : Spotify** > **Minuteur** (ou « Durée ») : 10 minutes. *Sans durée, la musique ne s'arrête pas et les actions suivantes ne se lancent pas.*
5. **Ajouter une action** : **Skills** > **Vos skills** (ou « Skills de développement ») > **Point de Brest**. *Si la skill n'apparaît pas : **Personnalisée** > `ouvre point de brest`.*
6. **Depuis** : choisir l'Echo Dot. Enregistrer.

Supprimer ensuite l'ancienne alarme de 6 h 20 (**Plus** > **Alarmes et minuteurs**) et l'ancienne routine « Alarme arrêtée », pour ne pas tout entendre en double.

Pour couper la musique plus tôt : « Alexa, stop ». Le briefing se lance quand même à la fin des 10 minutes. Pour l'entendre tout de suite : « Alexa, ouvre point de brest ».

## Voix de Pierre et mise à jour de la skill (une fois)

Chaque matin, la tâche Claude enregistre le briefing avec la voix de **Pierre** (logiciel libre Piper) dans `briefing.mp3`. La skill joue ce fichier. S'il manque ou ne correspond pas au texte du jour, elle lit le texte avec la voix **Mathieu** d'Alexa.

Dans la console Alexa (developer.amazon.com/alexa/console/ask > Point de Brest), trois réglages :

1. Onglet **Build** > menu de gauche **Interfaces** (ou « Interfaces » sous « Build ») > activer **Audio Player** > **Save Interfaces** (en haut).
2. Onglet **Build** > **Interaction Model** > **JSON Editor** : tout remplacer par le contenu de `skill/modele_interaction.json` > **Save** (ou Save Model) > **Build skill** (ou Build Model) et attendre « Build successful ».
3. Onglet **Code** > `lambda_function.py` : tout remplacer par le contenu de `skill/lambda_function.py` > **Save** > **Deploy**.

Pendant l'écoute : « Alexa, stop » arrête, « Alexa, reprends » repart là où elle s'était arrêtée.

Réglages possibles en haut de `skill/lambda_function.py` (voix de secours) : `VOIX = "Mathieu"` (ou `"Lea"`, `"Celine"`, `""` pour la voix d'Alexa) et `DEBIT`. Ceux de Pierre (débit, pauses) sont en haut de `outils/audio.sh`.

## Essayer

- « Alexa, ouvre point de brest » : le briefing doit commencer par « Nous sommes… ».
- Routine **Réveil** > triangle **▶** en haut à droite : la musique, puis le briefing.

Si l'Echo répond « Le briefing de ce matin n'a pas pu être récupéré » : vérifier que le dépôt est bien public.
Si l'Echo lance franceinfo ou de la musique au lieu du briefing : la skill n'est pas reconnue, refaire les étapes 5, 6 et 8.
