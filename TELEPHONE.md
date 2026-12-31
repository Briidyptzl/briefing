# Réveil par l'alarme du téléphone : briefing puis Spotify, sur l'Echo ou sur le téléphone

Quand vous arrêtez une alarme du téléphone **nommée « Briefing »** (section 8), vous entendez 1 minute 10 de musique au volume croissant, « Bonjour », vos rendez-vous du jour (agenda du téléphone), le briefing, puis la musique reprend :

1. Le téléphone télécharge le briefing du jour (préparé vers 4 h 30 par la tâche Claude).
2. **Si l'Echo est en ligne** : l'Echo lit le briefing (skill « point de brest »), puis joue votre playlist Spotify.
3. **Sinon** (point d'accès coupé, téléphone loin de l'Echo, Amazon injoignable) : le téléphone lit le briefing à voix haute, puis lance la playlist sur Spotify.

Le code est dans `telephone/reveil.js`. Il tourne dans **Termux** sur le téléphone, et **Tasker** le lance à l'arrêt de l'alarme.

**Avertissement** : le pilotage de l'Echo passe par la bibliothèque non officielle `alexa-remote2`, qui utilise la connexion de votre compte Amazon comme le ferait l'application Alexa. Amazon ne le prévoit pas : ça peut cesser de marcher après un changement chez Amazon. Dans ce cas, le script bascule automatiquement sur le téléphone. Spotify passe par son API officielle (compte Premium).

## L'Echo sur le point d'accès du téléphone

Sans box à la maison, l'Echo se connecte au **point d'accès Wi-Fi du téléphone**. C'est ce qui décide de l'appareil utilisé : téléphone à côté de l'Echo et point d'accès allumé, l'Echo est en ligne et lit le briefing ; téléphone ailleurs ou point d'accès coupé, l'Echo est hors ligne et c'est le téléphone qui lit.

Pour que l'Echo soit prêt au réveil :

- **Laisser le point d'accès allumé la nuit**, téléphone en charge.
- **Désactiver l'arrêt automatique du point d'accès** (Samsung Galaxy) : Paramètres > **Connexions** > **Point d'accès mobile et modem** > **Point d'accès mobile** > **⋮** (en haut à droite) > **Délai d'expiration** (ou Paramètres avancés > « Désactiver si aucun appareil connecté ») > **Jamais**.
- L'Echo garde le nom et le mot de passe du point d'accès : ne pas les changer, sinon refaire la configuration Wi-Fi de l'Echo dans l'application Alexa (Appareils > Echo Dot > Réseau Wi-Fi).

La musique de l'Echo passe alors par les **données mobiles** : environ 70 mégaoctets par heure d'écoute Spotify.

## Installation rapide

Après l'étape 1 (les applications), une seule commande dans Termux fait les étapes 2 à 7 en posant les questions une par une :

```
pkg install -y git && git clone https://github.com/Briidyptzl/briefing.git ~/briefing; bash ~/briefing/telephone/installer.sh
```

Il faut avoir sous la main le Client ID de l'application Spotify (étape 3, pas de Client secret), et le lien de la playlist. L'installateur peut être relancé sans risque. Il reste ensuite à régler Tasker (section 8).

## 1. Installer les applications (une fois)

Depuis **F-Droid** (pas le Play Store : les trois doivent venir de la même source) :

- **Termux**
- **Termux:API**
- **Termux:Tasker**

Et **Tasker** depuis le Play Store.

Réglages Android > Applications : pour **Termux**, **Termux:Tasker** et **Tasker**, Batterie : **Non restreinte**.

Pour **Termux**, en plus : Autorisations > **Fichiers et contenus multimédias** > **Autoriser la gestion de tous les fichiers**. Sans cela, Termux ne peut pas lire l'agenda déposé par Tasker (`EACCES: permission denied` dans le journal).

Sur Samsung, en plus : Paramètres > **Batterie** > **Limites d'utilisation en arrière-plan** > **Applications jamais en veille** > ajouter **Termux**, **Termux:API**, **Termux:Tasker** et **Tasker**. Sans cela, One UI peut endormir Tasker la nuit et le briefing ne part pas.

Pour **Termux:API** : Réglages Android > Applications > Termux:API > **Apparaître au-dessus** (ou « Afficher par-dessus les autres applications ») : **Autorisé**. C'est ce qui permet au menu du réveil de s'ouvrir tout seul.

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
3. **Settings** > **Basic Information** : copier le **Client ID** (32 lettres et chiffres). Le Client secret est inutile.

## 4. Remplir `config.json` (une fois)

Dans Termux : `nano config.json` (Ctrl+O pour enregistrer, Ctrl+X pour quitter).

| Champ | Quoi mettre |
|---|---|
| `echo_nom` | Le nom exact de l'Echo, donné par `node reveil.js appareils` (étape 6) |
| `wifi_maison` | Laisser vide (`""`) quand l'Echo passe par le point d'accès du téléphone. Sinon, le nom du Wi-Fi de la maison : l'Echo n'est utilisé que si le téléphone y est connecté |
| `nom_skill` | `point de brest` (le nom d'appel de la skill, voir [ALEXA.md](ALEXA.md)) |
| `volume_echo` | Volume de la **musique** sur l'Echo, de 0 à 100 (30 par défaut, soit 3 sur l'échelle de 0 à 10 de l'application Alexa) |
| `volume_voix_echo` | Volume de la **voix** (agenda, briefing) sur l'Echo. Absent : comme la musique |
| `volume_telephone` | Volume de la **musique** sur le téléphone, de 0 à 100 (40 par défaut) |
| `volume_voix_telephone` | Volume de la **voix** (agenda, briefing) sur le téléphone. Absent : comme la musique |
| `musique_fond` | `true` (par défaut) : sur le téléphone, la musique continue plus bas pendant la voix. `false` : elle se met en pause puis reprend |
| `musique_fond_echo` | `true` (par défaut) : sur l'Echo, le titre continue pendant « Bonjour », l'agenda et le briefing ; Alexa baisse la musique quand elle parle. Le briefing est alors lu par la voix d'Alexa : la voix de Pierre passe par la skill, qui couperait la musique. `false` : la musique se met en pause, Pierre lit le briefing, puis la musique reprend |
| `volume_fond_telephone` | Volume de la musique pendant la voix, sur le téléphone (15 par défaut) |
| `spotify_client_id` | Copié à l'étape 3 |
| `spotify_playlist` | Dans Spotify : playlist > ⋯ > Partager > Copier le lien. Le lien `https://open.spotify.com/playlist/ABC123?si=…` devient `spotify:playlist:ABC123` |<br>Ou `likes` : vos **titres likés**.
| `playlist_nom_alexa` | Ce qu'on dirait à Alexa pour cette playlist, par exemple `ma playlist réveil`. Sert si l'Echo n'apparaît pas dans Spotify |
| `musique_unique` | `true` (par défaut) : un seul titre, tiré au hasard dans la playlist, sert de réveil ; il reprend après le briefing jusqu'à sa fin, puis plus de musique. `false` : toute la playlist |
| `spotify_aleatoire` | `true` : chaque matin, un titre tiré au hasard dans la playlist ouvre le réveil, puis la playlist continue en aléatoire. Le script lit la liste des titres : il faut une playlist **créée par vous** ou `likes` (les playlists faites par Spotify, `37i9dQZF…`, sont illisibles) et la connexion Spotify refaite depuis cette version (`node reveil.js spotify-connexion`) |
| `intro_secondes` | Secondes de musique avant « Bonjour » (70 par défaut, 0 pour aucune). Le volume monte progressivement de `volume_depart` (10 par défaut) jusqu'au volume de la musique, atteint aux deux tiers, un cran à la fois. Pendant le briefing, la musique continue en fond (voir `musique_fond` et `musique_fond_echo`) |
| `debit_voix` | Vitesse de la voix du téléphone (1 = normale, 0.9 = plus posée) |
| `voix_moteur` | `com.google.android.tts` : voix Google, plus naturelle que celle de Samsung (section « Voix »). Vide : moteur par défaut du téléphone |
| `voix_hauteur` | Hauteur de la voix (1 = normale, 0.9 = un peu plus grave et chaleureuse) |
| `agenda` | `false` pour ne pas lire l'agenda. Absent ou `true` : agenda lu |
| `agenda_ignorer` | Entrées d'agenda à taire, par le début de leur titre. Par défaut `["^Semaine \\d+"]` (numéros de semaine). Exemple : `["^Semaine \\d+", "^Anniversaire"]` |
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

### Activer ou désactiver depuis l'Horloge : le mot « briefing »

Seules les alarmes dont le **nom contient « briefing »** lancent le réveil. Dans l'Horloge Samsung, ouvrir l'alarme > **Nom de l'alarme** :

- `Briefing` (ou `Briefing semaine`, `Réveil briefing`…) : **activé** pour cette alarme ;
- tout autre nom, ou aucun nom : **désactivé**, l'alarme sonne normalement.

Pour couper la fonction le week-end, par exemple : une alarme `Briefing` du lundi au vendredi, une alarme sans nom le samedi et le dimanche.

Le principe : quand une alarme sonne, l'Horloge affiche une notification avec son nom. Tasker y repère « briefing » et retient que cette alarme compte ; à son arrêt, il lance le réveil.

### Les tâches

Onglet **Tâches** :

1. + > nom `Briefing armé` > action **Variables** > **Définir variable** : `%BriefingArme` à `1`.
2. + > nom `Réveil` > actions, dans cet ordre :
   1. **Tâche** > **Si** : `%BriefingArme` ~ `1`
   2. **Variables** > **Définir variable** : `%debut` à `%TIMEMS - 43200000`, cocher **Faire le calcul**.
   3. **Variables** > **Définir variable** : `%fin` à `%TIMEMS + 86400000`, cocher **Faire le calcul**.
   4. **Fichier** > **Requête SQL** (lit l'agenda du téléphone, tous comptes confondus) :
      - Mode : **URI formatée**
      - Fichier : `content://com.android.calendar/instances/when/%debut/%fin`
      - Colonnes : `title,begin,allDay`
      - Trier par : `begin`
      - Séparateur de colonnes de sortie : `|`
      - Variable tableau : `%rdv`
   5. **Fichier** > **Écrire fichier** : Fichier `Tasker/agenda.txt`, Texte `%rdv(+§)`, ne pas cocher « Ajouter ».
   6. **Plugin** > **Termux:Tasker** > Configuration : Executable `reveil.sh`. Ne pas cocher « Wait for result » (la lecture dure plusieurs minutes).
   7. **Variables** > **Effacer variable** : `%BriefingArme`
   8. **Tâche** > **Fin si**

   Tasker demande l'accès à l'**Agenda** et aux **fichiers** à la première exécution : accepter. Sinon : Paramètres > Applications > Tasker > Autorisations.

   Le script ne lit l'agenda que si ce fichier a été écrit le jour même : lors d'un `test-telephone` lancé à la main, il n'y a pas d'agenda tant que Tasker n'a pas tourné aujourd'hui. Pour l'essayer : lancer la tâche `Réveil` avec ▶ dans Tasker (après avoir mis `%BriefingArme` à 1 avec la tâche `Briefing armé`).

### Les profils

Onglet **Profils** :

1. + > **Événement** > **Interface utilisateur** > **Notification** : Application propriétaire **Horloge**, Titre `*briefing*`. Associer la tâche `Briefing armé`.
   *Si l'essai 1 ne marche pas, mettre `*briefing*` dans le champ **Texte** au lieu de **Titre** : selon la version de One UI, le nom de l'alarme est dans l'un ou l'autre.*
2. + > **Événement** > **Système** > **Intent reçu** > Action : `com.samsung.sec.android.clockpackage.alarm.ALARM_STOPPED_IN_ALERT`, autres champs vides. Associer la tâche `Réveil`.
   *Repli, si cet intent ne déclenche rien (une mise à jour de One UI peut le supprimer) : **Interface utilisateur** > **Notification supprimée** > Application propriétaire **Horloge**. La mise en répétition supprime aussi la notification : le briefing partirait dès la répétition.*

L'alarme doit être réglée dans l'application **Horloge** de Samsung, pas dans une autre application de réveil.

### Essais

Régler une alarme 3 minutes plus tard dans l'Horloge, nommée `Briefing`. Pour suivre ce qui se passe : Tasker > ⋮ > **Plus** > **Historique d'exécution** (activer « Historique » dans les préférences si besoin).

1. **Arrêter** l'alarme (glisser la croix) : le briefing démarre. Dans l'historique : `Briefing armé` puis `Réveil`.
2. Recommencer et appuyer sur **Répéter** : le briefing ne démarre **pas**. Il démarre quand on arrête l'alarme pour de bon.
3. Recommencer avec une alarme **sans nom** et l'arrêter : rien ne se passe.

En cas d'écart, noter le numéro de l'essai et ce que montre l'historique.

## Pendant le réveil : le menu

Le réveil se déroule en quatre étapes : **introduction** (la musique monte doucement), **Bonjour et agenda**, **infos** (le briefing), **musique**. On peut sauter des étapes ou tout arrêter, sur l'Echo comme sur le téléphone.

**Le menu** s'ouvre tout seul au début du réveil, comme l'écran d'une alarme (téléphone déverrouillé : tout de suite ; verrouillé : au déverrouillage). On peut aussi l'ouvrir en touchant la notification **Point du matin**. Il propose :

- **Passer l'introduction** : la musique reste, « Bonjour » et l'agenda commencent tout de suite ;
- **Aller directement aux infos** : sans l'agenda ;
- **Passer à la musique** : sans le reste ;
- **Tout arrêter** : voix et musique ;
- **Fermer ce menu** : le réveil continue normalement.

Le menu revient après chaque choix, avec seulement les étapes encore à venir, jusqu'à la musique. Pour qu'il ne s'ouvre pas tout seul : `"menu_auto": false` dans `config.json` (il reste dans la notification).

**La notification** a aussi trois boutons directs : **Aller aux infos**, **Musique**, **Arrêter**.

Sur le téléphone, la voix s'arrête aussitôt. Sur l'Echo, il faut compter une ou deux secondes ; « Alexa, stop » marche aussi.

Depuis Termux : `node reveil.js aller infos` (ou `agenda`, `musique`), `node reveil.js stop`, `node reveil.js menu`.

## Voix

Le briefing est joué avec la voix de **Pierre**, enregistrée chaque matin par la tâche Claude (`briefing.mp3`), sur l'Echo comme sur le téléphone. « Bonjour » et l'agenda, qui restent sur le téléphone, sont dits par la voix du téléphone ou par celle d'Alexa. Si l'enregistrement du jour manque, le texte entier est lu par ces voix. `"audio": false` dans `config.json` désactive l'enregistrement.

Sur le téléphone, la musique continue en fond pendant la voix : la voix passe par le canal « alarme » d'Android, qui a son propre volume (`volume_voix_telephone`), et la musique baisse à `volume_fond_telephone`. Il faut le lecteur `play-audio` (`pkg install play-audio`, fait par l'installateur). Sur l'Echo, c'est impossible : il ne joue qu'un son à la fois, la musique se met donc en pause pendant la voix et reprend ensuite.

## Voix plus naturelle sur le téléphone (une fois)

La voix Google est plus naturelle que celle de Samsung :

1. Play Store : installer ou mettre à jour **Services vocaux de Google** (« Speech Services by Google »).
2. Paramètres > **Gestion globale** > **Langue** (ou « Langue et saisie ») > **Synthèse vocale** :
   - **Moteur préféré** : **Services vocaux de Google** ;
   - ⚙ à côté du moteur > **Installer les données vocales** > **Français (France)** > télécharger, puis choisir la voix qui vous plaît (elles sont numérotées, essayer chacune avec ▶) ;
   - **Débit** et **Ton** : un cran sous le milieu donnent une voix plus posée.
3. Dans `config.json`, laisser `"voix_moteur": "com.google.android.tts"`.

Essai : `node reveil.js test-telephone`, puis **Passer à la musique** dès que la voix vous convient.

Pour la voix de l'Echo, voir [ALEXA.md](ALEXA.md), « Voix ».

## En cas de problème

Tout est noté dans `~/briefing/telephone/journal.log` : `tail -30 ~/briefing/telephone/journal.log`.

| Message | Que faire |
|---|---|
| `pas encore connecté à Amazon` ou erreur d'authentification | Relancer `node reveil.js echo-connexion` |
| `pas encore connecté à Spotify` ou `jeton Spotify refusé` | Relancer `node reveil.js spotify-connexion` |
| `aucun appareil Alexa nommé…` | Corriger `echo_nom` avec le nom donné par `node reveil.js appareils` |
| `Wi-Fi illisible` | Laisser `wifi_maison` vide, ou autoriser la localisation pour Termux:API |
| Rien ne sort de l'Echo, rien du téléphone | L'Echo venait de perdre le point d'accès mais Amazon le croyait encore en ligne (cela dure quelques minutes). Garder le point d'accès allumé la nuit (section suivante) |
| L'Echo lance franceinfo | La skill n'est pas reconnue : voir [ALEXA.md](ALEXA.md), étape 2 |
| La musique coupe la fin du briefing | Baisser `CARACTERES_PAR_SECONDE` en haut de `reveil.js` (par exemple 12) |
| La routine se coupe, et le journal finit sur `Étape : …` sans `Fin du réveil` ni `Erreur` | Android a arrêté Termux. Voir ci-dessous |
| `Réveil interrompu par le système` | Idem |
| Le menu ne s'ouvre pas tout seul | Autoriser **Apparaître au-dessus** pour Termux:API (section 1). Il reste accessible en touchant la notification |

### La routine se coupe

Le journal note chaque étape (`Début du réveil`, `Étape : infos`…) et la fin (`Fin du réveil`, `Arrêté depuis le téléphone` ou `Erreur : …`). Si rien n'explique l'arrêt, c'est Android qui a fermé Termux. Trois réglages, une fois :

1. **Batterie** : section 1 (Non restreinte, et Applications jamais en veille), pour Termux, Termux:API, Termux:Tasker et Tasker.
2. **Processus enfants** : Paramètres > À propos du téléphone > Informations sur le logiciel > toucher 7 fois **Numéro de version** (active les Options de développement). Puis Paramètres > **Options de développement** > **Désactiver les restrictions des processus enfants** : activé. Sans cela, Android arrête les programmes lancés par Termux (le « phantom process killer »).
3. **Termux reste éveillé** : la notification de Termux > **Acquire wakelock** (le lanceur le fait aussi au réveil).

Ensuite, essayer avec `node reveil.js test-echo`, l'écran éteint, et regarder la fin du journal : `tail -30 ~/briefing/telephone/journal.log`.
