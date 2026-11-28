# Briefing du matin

Chaque matin vers 4 h 30, une tâche Claude dans le cloud rédige `briefing.txt` (date, météo à Brest aujourd'hui et demain, point géopolitique) en suivant [CONSIGNES.md](CONSIGNES.md), puis le pousse sur la branche `claude/briefing`.

Au réveil, le téléphone Android (Tasker) lit l'agenda du jour stocké sur le téléphone, puis télécharge ce fichier et le lit à voix haute ; le son part sur l'Echo Dot en Bluetooth. Voir [ANDROID.md](ANDROID.md).

- `archive/` : briefings des jours précédents.
