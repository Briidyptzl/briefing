# Faire lire le briefing par l'Echo à l'arrêt de l'alarme

Aucun téléphone ni Bluetooth : une skill Alexa privée lit `briefing.txt` sur GitHub, et une routine la lance quand vous arrêtez l'alarme de l'Echo.

## 1. Rendre le dépôt public (une fois)

github.com/Briidyptzl/briefing > **Settings** > tout en bas, **Danger Zone** > **Change visibility** > **Change to public** > cocher « I want to make this repository public » > **Make this repository public** (GitHub peut demander une confirmation).

Le dépôt ne contient que les consignes et les briefings (météo, actualité) : rien de personnel.

## 2. Créer la skill (une fois)

Sur **developer.amazon.com/alexa/console/ask**, connecté avec le même compte Amazon que l'Echo :

1. **Create Skill** (Créer une skill).
2. **Name** : `Briefing du matin` ; **Primary locale** : **French (FR)** ; **Next**.
3. **Type of experience** : *Other* ; **Model** : **Custom** ; **Hosting** : **Alexa-hosted (Python)** ; **Next**.
4. **Template** : **Start from Scratch** ; **Next** puis **Create Skill**. Attendre une minute que la skill soit créée.
5. Onglet **Build** > **Invocations** > **Skill Invocation Name** : `briefing du matin` > **Save**.
   *(Ou : Interaction Model > JSON Editor, coller le contenu de `skill/modele_interaction.json`, Save.)*
6. **Build skill** (bouton en haut) et attendre « Build successful ».
7. Onglet **Code** : ouvrir `lambda/lambda_function.py`, **tout remplacer** par le contenu de `skill/lambda_function.py` du dépôt, puis **Save** et **Deploy**.
8. Onglet **Test** : en haut, passer « Skill testing is enabled in » de *Off* à **Development**. Taper `ouvre briefing du matin` : le briefing doit s'afficher et être lu.

La skill reste en mode développement : elle n'est utilisable que sur votre compte, sans publication.

## 3. La routine (une fois)

Application Alexa > **Plus** > **Routines** > **+** :

1. **Quand ceci se produit** : **Alarme** > votre Echo Dot > **Alarme arrêtée**.
2. **Ajouter une action** : **Personnalisée** > taper `ouvre briefing du matin`.
3. (Facultatif) ajouter avant l'action **Calendrier** si votre agenda est relié à Alexa.
4. **Depuis** : choisir l'Echo Dot. Enregistrer.

Essai : dire « Alexa, ouvre briefing du matin », ou lancer la routine avec ▶ dans l'application.

Si l'Echo répond « Le briefing de ce matin n'a pas pu être récupéré » : vérifier que le dépôt est bien public.
