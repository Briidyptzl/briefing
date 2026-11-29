# Briefing du matin

Chaque matin vers 4 h 30, une tâche Claude dans le cloud rédige `briefing.txt` (date, météo à Brest aujourd'hui et demain, point géopolitique) en suivant [CONSIGNES.md](CONSIGNES.md), puis le pousse sur la branche `claude/briefing`.

Au réveil, une routine Alexa programmée à heure fixe lance la skill privée « point de brest » (code dans `skill/`), qui lit ce fichier sur l'Echo. Voir [ALEXA.md](ALEXA.md). L'ancienne solution par téléphone (Tasker + Bluetooth) reste décrite dans [ANDROID.md](ANDROID.md).

- `archive/` : briefings des jours précédents.
