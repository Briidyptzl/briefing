#!/data/data/com.termux/files/usr/bin/bash
# Installation guidée du réveil dans Termux (voir TELEPHONE.md).
# À lancer avec :  bash ~/briefing/telephone/installer.sh
# Peut être relancé sans risque : il garde ce qui est déjà fait.
set -e

DOSSIER="$HOME/briefing/telephone"
titre() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }
demander() { # demander "question" "valeur par défaut" -> REPONSE
    local q="$1" d="$2"
    if [ -n "$d" ]; then read -r -p "$q [$d] : " REPONSE; REPONSE="${REPONSE:-$d}"
    else read -r -p "$q : " REPONSE; fi
}
config() { # config clé valeur : écrit dans config.json (valeur texte, true/false ou nombre)
    node -e '
        const fs = require("fs"), f = "config.json";
        const c = JSON.parse(fs.readFileSync(f, "utf8"));
        let v = process.argv[2];
        if (v === "true" || v === "false") v = v === "true";
        else if (/^[0-9]+(\.[0-9]+)?$/.test(v)) v = Number(v);
        c[process.argv[1]] = v;
        fs.writeFileSync(f, JSON.stringify(c, null, 2), { mode: 0o600 });
    ' "$1" "$2"
}
lire() { node -e 'const c=require("./config.json"); console.log(c[process.argv[1]] ?? "")' "$1"; }

titre "1/6 Paquets Termux"
pkg upgrade -y
pkg install -y nodejs git termux-api play-audio

titre "2/6 Code"
if [ -d "$HOME/briefing/.git" ]; then git -C "$HOME/briefing" pull --ff-only
else git clone https://github.com/Briidyptzl/briefing.git "$HOME/briefing"; fi
cd "$DOSSIER"
npm install --omit=dev --no-fund --no-audit
[ -f config.json ] || cp config.exemple.json config.json
chmod 600 config.json

titre "3/6 Spotify"
echo "Il faut une application Spotify (TELEPHONE.md, étape 3) :"
echo "developer.spotify.com/dashboard > Create app > Redirect URI : http://127.0.0.1:8888/callback > Web API."
echo "Le Client ID est dans la fiche : Settings > Basic Information. 32 lettres et chiffres, sans @."
while :; do
    ACTUEL=$(lire spotify_client_id)
    [[ "$ACTUEL" =~ ^[0-9a-fA-F]{32}$ ]] || ACTUEL=""
    demander "Client ID" "$ACTUEL"
    REPONSE=$(printf '%s' "$REPONSE" | tr -d '[:space:]')
    [[ "$REPONSE" =~ ^[0-9a-fA-F]{32}$ ]] && break
    echo "Ce n'est pas un Client ID (ni l'e-mail, ni le mot de passe) : recopier le code de 32 caractères."
done
[ "$REPONSE" = "$(lire spotify_client_id)" ] || CLIENT_CHANGE=1
config spotify_client_id "$REPONSE"
config spotify_client_secret ""   # inutile : connexion PKCE
echo "Lien de la playlist du réveil (Spotify > playlist > ⋯ > Partager > Copier le lien), ou « likes » pour vos titres likés."
demander "Lien" "$(lire spotify_playlist)"
if printf '%s' "$REPONSE" | grep -qiE '^(likes?|titres? lik)'; then
    config spotify_playlist "likes"
else
    ID=$(printf '%s' "$REPONSE" | sed -E 's#.*playlist[/:]([A-Za-z0-9]+).*#\1#')
    config spotify_playlist "spotify:playlist:$ID"
fi
demander "Nom de cette playlist pour Alexa (ce que vous lui diriez)" "$(lire playlist_nom_alexa)"; config playlist_nom_alexa "$REPONSE"
demander "Lecture aléatoire ? (true/false)" "$(lire spotify_aleatoire)"; config spotify_aleatoire "$REPONSE"

if [ ! -f spotify-jeton.json ] || [ "$CLIENT_CHANGE" = 1 ]; then
    echo "Connexion à Spotify : la page va s'ouvrir, connectez-vous et acceptez."
    node reveil.js spotify-connexion
else echo "Spotify déjà connecté."; fi

titre "4/6 Amazon"
if [ ! -f alexa-cookie.json ]; then
    echo "Connexion à Amazon : ouvrez http://127.0.0.1:3456/ dans le navigateur du téléphone,"
    echo "connectez-vous avec le compte de l'Echo, puis revenez dans Termux."
    termux-open-url "http://127.0.0.1:3456/" 2>/dev/null &
    node reveil.js echo-connexion
else echo "Amazon déjà connecté."; fi

titre "5/6 Choix de l'Echo"
mapfile -t NOMS < <(node reveil.js noms-alexa)
if [ "${#NOMS[@]}" -eq 0 ]; then echo "Aucun appareil Alexa trouvé : relancer l'installateur."; exit 1; fi
for i in "${!NOMS[@]}"; do echo "  $((i + 1)). ${NOMS[$i]}"; done
demander "Numéro de l'Echo Dot" "1"
config echo_nom "${NOMS[$((REPONSE - 1))]}"
demander "Volume de l'Echo (0 à 100)" "$(lire volume_echo)"; config volume_echo "$REPONSE"
config wifi_maison ""

titre "6/6 Lanceur pour Tasker et accès à l'agenda"
if [ ! -d "$HOME/storage" ]; then
    echo "Autorisez Termux à accéder aux fichiers (pour lire l'agenda déposé par Tasker)."
    termux-setup-storage
    sleep 3
fi
mkdir -p "$HOME/.termux/tasker"
cp reveil.sh "$HOME/.termux/tasker/reveil.sh"
chmod +x "$HOME/.termux/tasker/reveil.sh"

echo
echo "Installation terminée. Essais :"
echo "  cd ~/briefing/telephone && node reveil.js test-echo"
echo "  cd ~/briefing/telephone && node reveil.js test-telephone"
echo "Il reste à régler Tasker : TELEPHONE.md, section 8."
