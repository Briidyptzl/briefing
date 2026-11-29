#!/usr/bin/env bash
# Enregistre briefing.txt avec la voix de Pierre (Piper, logiciel libre, sans clé).
# Produit briefing.mp3 et audio.json à côté du texte. Utilisé par la tâche du matin
# (CONSIGNES.md) :  bash outils/audio.sh briefing.txt
# En cas d'échec, rien n'est écrit : l'Echo et le téléphone liront le texte.
set -euo pipefail

TEXTE="${1:-briefing.txt}"
SORTIE="$(dirname "$TEXTE")"
VOIX="fr_FR-upmc-medium"   # locuteurs : jessica (0), pierre (1)
LOCUTEUR=1
LENTEUR=1.05               # 1 = débit normal, plus grand = plus lent
PAUSE=0.35                 # silence entre les phrases, en secondes
MODELES="${PIPER_MODELES:-$HOME/.cache/piper}"
SOURCE="https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/upmc/medium"

command -v ffmpeg >/dev/null || { echo "audio : ffmpeg absent" >&2; exit 1; }
python3 -c "import piper" 2>/dev/null || pip install --quiet "piper-tts==1.8.0"

mkdir -p "$MODELES"
for f in "$VOIX.onnx" "$VOIX.onnx.json"; do
    [ -s "$MODELES/$f" ] || curl -fsSL --retry 3 "$SOURCE/$f" -o "$MODELES/$f"
done

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Le texte tel que l'Echo et le téléphone le liront (espaces de début et de fin retirés) :
# son empreinte permet de vérifier que l'audio correspond bien au texte du jour.
python3 - "$TEXTE" "$TMP/texte.txt" <<'PY'
import sys
texte = open(sys.argv[1], encoding="utf-8").read().strip()
open(sys.argv[2], "w", encoding="utf-8").write(texte)
PY

python3 -m piper -m "$MODELES/$VOIX.onnx" -s "$LOCUTEUR" --length-scale "$LENTEUR" \
    --sentence-silence "$PAUSE" -i "$TMP/texte.txt" -f "$TMP/voix.wav" 2>"$TMP/piper.log" \
    || { cat "$TMP/piper.log" >&2; exit 1; }

# MP3 mono 48 kbit/s, 24 kHz : compatible Alexa, environ 1 Mo pour 3 minutes.
# Une seconde de silence au début, pour que la première syllabe ne soit pas coupée.
ffmpeg -loglevel error -y -f lavfi -t 1 -i anullsrc=r=24000:cl=mono -i "$TMP/voix.wav" \
    -filter_complex "[1:a]aresample=24000,aformat=channel_layouts=mono[v];[0:a][v]concat=n=2:v=0:a=1" \
    -ac 1 -ar 24000 -b:a 48k "$TMP/briefing.mp3"

DUREE=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$TMP/briefing.mp3")
python3 - "$TMP/texte.txt" "$DUREE" "$TMP/audio.json" <<'PY'
import hashlib, json, sys
texte = open(sys.argv[1], encoding="utf-8").read()
json.dump({"sha256": hashlib.sha256(texte.encode("utf-8")).hexdigest(),
           "duree": round(float(sys.argv[2])), "voix": "pierre"},
          open(sys.argv[3], "w"), indent=2)
PY

mv "$TMP/briefing.mp3" "$SORTIE/briefing.mp3"
mv "$TMP/audio.json" "$SORTIE/audio.json"
echo "audio : $SORTIE/briefing.mp3 ($(printf '%.0f' "$DUREE") s)"
