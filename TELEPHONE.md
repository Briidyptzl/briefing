# Réveil par l'alarme du téléphone : briefing puis Spotify, sur l'Echo ou sur le téléphone

Quand vous arrêtez l'alarme du téléphone :

1. Le téléphone télécharge le briefing du jour (préparé vers 4 h 30 par la tâche Claude).
2. **Si vous êtes sur le Wi-Fi de la maison et que l'Echo est en ligne** : l'Echo lit le briefing (skill « point de brest »), puis joue votre playlist Spotify.
3. **Sinon** (absent, Echo débranché, Amazon injoignable) : le téléphone lit le briefing à voix haute, puis lance la playlist sur Spotify.

Le code est dans `telephone/reveil.js`. Il tourne dans **Termux** sur le téléphone, et **Tasker** le lance à l'arrêt de l'alarme.

**Avertissement** : le pilotage de l'Echo passe par la bibliothèque non officielle `alexa-remote2`, qui utilise la connexion de votre compte Amazon comme le ferait l'application Alexa. Amazon ne le prévoit pas : ça peut cesser de marcher après un changement chez Amazon. Dans ce cas, le script bascule automatiquement sur le téléphone. Spotify passe par son API officielle (compte Premium).

## 1. Installer les applications (une fois)

Depuis **F-Droid** (pas le Play Store : les trois doivent venir de la même source) :

- **Termux**
- **Termux:API**
- **Termux:Tasker**

Et **Tasker** depuis le Play Store.

Réglages Android > Applications : pour **Termux** et **Tasker**, Batterie : **Non restreinte**. Pour **Termux:API**, autoriser la **Localisation** (nécessaire pour lire le nom du Wi-Fi).

## 2. Installer le code dans Termux (une fois)

Ouvrir Termux et taper :

```
pkg update
pkg install nodejs git termux-api
git clone https://github.com/Briidyptzl/briefing.git ~/briefing
cd ~/briefing/telephone
npm install
cp config.exemple.json config.json
```

Pour récupérer plus tard une nouvelle version du code : `cd ~/briefing && git pull`.

## 3. Créer l'application Spotify (une fois)

1. **developer.spotify.com/dashboard**, connecté avec votre compte Spotify > **Create app**.
2. Nom : `Réveil` ; description : au choix ; **Redirect URI** : `http://127.0.0.1:8888/callback` ; cocher **Web API** ; enregistrer.
3. **Settings** : copier le **Client ID** et le **Client secret**.

## 4. Remplir `config.json` (une fois)

Dans Termux : `nano config.json` (Ctrl+O pour enregistrer, Ctrl+X pour quitter).

| Champ | Quoi mettre |
|---|---|
| `echo_nom` | Le nom exact de l'Echo, donné par `node reveil.js appareils` (étape 6) |
| `wifi_maison` | Le nom du Wi-Fi de la maison. Vide (`""`) : pas de vérification |
| `nom_skill` | `point de brest` (le nom d'appel de la skill, voir [ALEXA.md](ALEXA.md)) |
| `volume_echo` | Volume de l'Echo, de 0 à 100 |
| `spotify_client_id`, `spotify_client_secret` | Copiés à l'étape 3 |
| `spotify_playlist` | Dans Spotify : playlist > ⋯ > Partager > Copier le lien. Le lien `https://open.spotify.com/playlist/ABC123?si=…` devient `spotify:playlist:ABC123` |
| `playlist_nom_alexa` | Ce qu'on dirait à Alexa pour cette playlist, par exemple `ma playlist réveil`. Sert si l'Echo n'apparaît pas dans Spotify |
| `spotify_aleatoire` | `true` pour la lecture aléatoire |
| `debit_voix` | Vitesse de la voix du téléphone (1 = normale) |
| `github_token` | Vide si le dépôt est public |

Ces informations ne quittent pas le téléphone : `config.json` et les jetons sont exclus du dépôt.

## 5. Se connecter à Amazon et à Spotify (une fois)

Dans Termux, dans `~/briefing/telephone` :

```
node reveil.js echo-connexion
```

Ouvrir **http://127.0.0.1:3456/** dans le navigateur du téléphone, se connecter au compte Amazon de l'Echo (code de vérification compris). Termux affiche « Connexion à Amazon réussie ».

```
node reveil.js spotify-connexion
```

La page Spotify s'ouvre : accepter. Termux affiche « Connexion à Spotify réussie ».

## 6. Vérifier

```
node reveil.js appareils
```

Copier le nom de l'Echo dans `echo_nom` de `config.json`. Puis :

```
node reveil.js test-echo
node reveil.js test-telephone
```

Le premier doit faire lire le briefing par l'Echo puis lancer la musique, le second la même chose sur le téléphone.

## 7. Le lanceur pour Tasker (une fois)

Dans Termux :

```
mkdir -p ~/.termux/tasker
cp ~/briefing/telephone/reveil.sh ~/.termux/tasker/
chmod +x ~/.termux/tasker/reveil.sh
```

Paramètres Android > Applications > Tasker > Autorisations > Autorisations supplémentaires : autoriser **Exécuter des commandes dans l'environnement Termux**.

## 8. Le déclencheur Tasker : l'arrêt de l'alarme (une fois)

Onglet **Tâches** > + > nom `Réveil` > action **Plugin** > **Termux:Tasker** > Configuration : Executable `reveil.sh`. Ne pas cocher « Wait for result » (la lecture dure plusieurs minutes).

Onglet **Profils** > + > **Événement**, selon l'horloge du téléphone :

- **Samsung** : **Système** > **Intent reçu** > Action : `com.samsung.sec.android.clockpackage.alarm.ALARM_STOPPED_IN_ALERT`
- **Autres (Horloge Google…)** : **Interface utilisateur** > **Notification supprimée** > Application propriétaire : **Horloge**. Attention : la mise en répétition de l'alarme supprime aussi la notification ; si le briefing part dès la répétition, le signaler pour ajuster.

Associer la tâche `Réveil`.

Essai : régler une alarme dans 2 minutes, l'arrêter, le briefing doit démarrer.

## En cas de problème

Tout est noté dans `~/briefing/telephone/journal.log` : `tail -30 ~/briefing/telephone/journal.log`.

| Message | Que faire |
|---|---|
| `pas encore connecté à Amazon` ou erreur d'authentification | Relancer `node reveil.js echo-connexion` |
| `pas encore connecté à Spotify` ou `jeton Spotify refusé` | Relancer `node reveil.js spotify-connexion` |
| `aucun appareil Alexa nommé…` | Corriger `echo_nom` avec le nom donné par `node reveil.js appareils` |
| `Wi-Fi illisible` | Autoriser la localisation pour Termux:API, ou laisser `wifi_maison` vide |
| L'Echo lance franceinfo | La skill n'est pas reconnue : voir [ALEXA.md](ALEXA.md), étape 2 |
| La musique coupe la fin du briefing | Baisser `CARACTERES_PAR_SECONDE` en haut de `reveil.js` (par exemple 12) |
