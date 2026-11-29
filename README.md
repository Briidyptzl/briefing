# Briefing du matin

Chaque matin vers 4 h 30, une tâche Claude dans le cloud rédige `briefing.txt` (date, météo à Brest aujourd'hui et demain, point géopolitique) en suivant [CONSIGNES.md](CONSIGNES.md), l'enregistre avec la voix de Pierre (`briefing.mp3`, logiciel libre Piper, script `outils/audio.sh`), puis pousse le tout sur la branche `claude/briefing`.

À l'arrêt de l'alarme du téléphone, un script (Termux + Tasker) fait lire le briefing puis lance Spotify, sur l'Echo s'il est disponible, sinon sur le téléphone : voir [TELEPHONE.md](TELEPHONE.md) et `telephone/`.

Sans le téléphone, une routine Alexa programmée à heure fixe lance la skill privée « point de brest » (code dans `skill/`), qui lit ce fichier sur l'Echo. Voir [ALEXA.md](ALEXA.md). La toute première solution (Tasker + Bluetooth) reste décrite dans [ANDROID.md](ANDROID.md).

- `archive/` : briefings des jours précédents.
