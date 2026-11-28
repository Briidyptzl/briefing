# Lecture du briefing sur Android (MacroDroid) et l'Echo Dot

À faire une seule fois. Les intitulés exacts de MacroDroid peuvent légèrement varier selon la version.

## 1. Appairer le téléphone et l'Echo Dot en Bluetooth

1. Dire : « Alexa, appaire. »
2. Sur le téléphone : Paramètres > Appareils connectés > Associer un nouvel appareil > choisir « Echo Dot-XXX ».
3. Ensuite, pour reconnecter : « Alexa, connecte mon téléphone » (ou automatiquement quand le Bluetooth s'active).

## 2. Créer le jeton d'accès GitHub (lecture seule, ce dépôt uniquement)

Le dépôt est privé : le téléphone a besoin d'un jeton pour lire `briefing.txt`. Vous le créez vous-même.

1. github.com > photo de profil > Settings > Developer settings > Personal access tokens > **Fine-grained tokens** > Generate new token.
2. Nom : `briefing-telephone` ; expiration : 1 an ; **Repository access : Only select repositories > Briidyptzl/briefing**.
3. Permissions > Repository permissions > **Contents : Read-only**. Rien d'autre.
4. Generate token, copier le jeton (`github_pat_…`) : il ne sera plus affiché.

Ce jeton ne permet que de lire ce dépôt. En cas de perte du téléphone, le révoquer sur la même page.

## 3. La macro MacroDroid

Installer **MacroDroid** (Play Store, gratuit). Créer une macro « Briefing du matin ».

### Déclencheur

- **Option A (au réveil)** : déclencheur *Réveil / Alarme* > *Alarme arrêtée* (si proposé par votre version et votre application Horloge).
- **Option B (heure fixe)** : *Date/Heure* > *Jour/Heure* > 6 h 05, tous les jours.

### Actions, dans cet ordre

1. **Connectivité > Bluetooth > Activer**.
2. **Attendre** 10 secondes (le temps que l'Echo se connecte).
3. **Connectivité > Requête HTTP** :
   - Méthode : `GET`
   - URL : `https://api.github.com/repos/Briidyptzl/briefing/contents/briefing.txt?ref=claude/briefing`
   - En-têtes :
     - `Authorization` : `Bearer github_pat_…` (votre jeton)
     - `Accept` : `application/vnd.github.raw`
   - Enregistrer la réponse dans une variable locale texte : `briefing`
4. **Média > Énoncer le texte** (Speak text) :
   - Texte : `{lv=briefing}`
   - Flux audio : **Média / Musique** (sinon le son reste sur le téléphone)
   - Cocher « Attendre la fin de l'énoncé ».

### Réglages Android utiles

- Paramètres > Applications > MacroDroid > Batterie : **Non restreinte** (sinon la macro peut être retardée).
- Paramètres > Accessibilité > Synthèse vocale : moteur Google, langue **Français**, débit un peu plus lent que la normale.

## 4. Essayer

Dans MacroDroid, ouvrir la macro > menu ⋮ > *Tester les actions*. Le briefing doit sortir sur l'Echo Dot.

Si la voix lit un message d'erreur en anglais (« Bad credentials », « Not Found ») : vérifier le jeton et l'URL ; le fichier n'existe qu'après le premier passage de la tâche cloud.
