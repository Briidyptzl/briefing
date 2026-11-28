# Lecture du briefing sur Android (Tasker) et l'Echo Dot

À faire une seule fois. L'agenda reste sur le téléphone : c'est le téléphone qui lit les rendez-vous du jour, puis le texte préparé dans le cloud (date, météo à Brest, point géopolitique).

On utilise **Tasker** (Play Store, environ 4 €) : contrairement à MacroDroid, il sait lire l'agenda du téléphone. Les intitulés exacts peuvent légèrement varier selon la version.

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

## 3. La tâche Tasker « Briefing »

Au premier lancement, accorder à Tasker l'accès à l'**Agenda** (Paramètres > Applications > Tasker > Autorisations > Agenda : Autoriser).

Onglet **Tâches** > + > nom `Briefing`. Actions, dans cet ordre :

1. **Réseau > Bluetooth** : Activé.
2. **Tâche > Attendre** : 10 secondes (le temps que l'Echo se connecte).
3. **Variables > Définir variable** : `%debut` = `%TIMEMS - ((%TIMES + 3600) % 86400) * 1000` ; cocher « Faire le calcul ». *(Minuit du jour, heure d'hiver ; en été remplacer 3600 par 7200.)*
4. **Variables > Définir variable** : `%fin` = `%debut + 86400000` ; cocher « Faire le calcul ».
5. **Fichier > Requête SQL** :
   - Mode : **URI formatée**
   - Fichier : `content://com.android.calendar/instances/when/%debut/%fin`
   - Colonnes : `title,begin,allDay`
   - Trier par : `begin`
   - Variable de sortie : `%rdv` *(chaque ligne : titre, début en millisecondes, journée entière)*
6. **Variables > Définir variable** : `%texte` = `Bonjour.`
7. **Tâche > Si** `%rdv(#)` est égal à `0` :
   - **Variables > Ajouter à la variable** `%texte` : ` Votre agenda est libre aujourd'hui.`
8. **Tâche > Sinon** :
   - **Tâche > Pour** variable `%ligne`, éléments `%rdv()` :
     - **Variables > Séparer variable** `%ligne`, séparateur `,`
     - **Variables > Convertir** `%ligne2` : millisecondes en heure (`%ligne2` / 1000 → *Seconds to Time*), résultat `%heure`
     - **Tâche > Si** `%ligne3` égal à `1` : **Ajouter à la variable** `%texte` : ` Toute la journée : %ligne1.`
     - **Sinon** : **Ajouter à la variable** `%texte` : ` À %heure, %ligne1.`
     - **Fin si**
   - **Fin pour**
9. **Tâche > Fin si**.
10. **Réseau > Requête HTTP** :
    - Méthode : `GET`
    - URL : `https://api.github.com/repos/Briidyptzl/briefing/contents/briefing.txt?ref=claude/briefing`
    - En-têtes (un par ligne) :
      `Authorization:Bearer github_pat_…` (votre jeton)
      `Accept:application/vnd.github.raw`
    - Le texte arrive dans `%http_data`.
11. **Alerte > Dire** : `%texte`, flux **Média**, cocher « Respecter la fin ».
12. **Alerte > Dire** : `%http_data`, flux **Média**, cocher « Respecter la fin ».

## 4. Le déclencheur : l'arrêt de l'alarme de l'Echo

Le réveil sonne sur l'Echo. Une routine Alexa prévient le téléphone quand vous l'arrêtez, et Tasker lance le briefing à la réception de cette notification.

### Dans l'application Alexa (sur le téléphone)

Plus > **Routines** > + :

1. **Nom** : `Briefing`.
2. **Quand ceci se produit** : **Alarme** > choisir l'Echo Dot > **Alarme arrêtée** (« Lorsque l'alarme est désactivée »).
3. **Ajouter une action** : **Messagerie** > **Envoyer une notification** > texte : `Briefing du matin`.
4. Enregistrer.

Vérifier que les notifications de l'application Amazon Alexa sont autorisées sur le téléphone (Paramètres > Applications > Amazon Alexa > Notifications).

### Dans Tasker

1. Paramètres Android > Notifications > **Accès aux notifications** : autoriser **Tasker**.
2. Onglet **Profils** > + > **Événement** > **Interface utilisateur** > **Notification** :
   - Application propriétaire : **Amazon Alexa**
   - Texte : `*Briefing du matin*`
3. Associer la tâche `Briefing`.

**Solution de repli** si la routine ne propose pas le déclencheur « Alarme » : profil **Heure** > 6 h 05, juste après l'alarme.

## Réglages Android utiles

- Paramètres > Applications > Tasker > Batterie : **Non restreinte**.
- Paramètres > Accessibilité > Synthèse vocale : moteur Google, langue **Français**, débit un peu plus lent que la normale.

## 5. Essayer

Ouvrir la tâche `Briefing` > bouton ▶ (lecture). Le briefing doit sortir sur l'Echo Dot.

Si la voix lit un message d'erreur en anglais (« Bad credentials », « Not Found ») : vérifier le jeton et l'URL.
