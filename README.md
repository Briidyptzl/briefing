# Briefing du matin

Chaque matin vers 4 h 30, une tâche Claude dans le cloud rédige `briefing.txt` (agenda du jour, météo à Brest aujourd'hui et demain, point géopolitique) en suivant [CONSIGNES.md](CONSIGNES.md), puis le pousse sur la branche `claude/briefing`.

Au réveil, le téléphone Android (MacroDroid) télécharge ce fichier et le lit à voix haute ; le son part sur l'Echo Dot en Bluetooth. Voir [ANDROID.md](ANDROID.md).

- `config/agenda_ics.txt` : adresse(s) iCal secrète(s) de l'agenda, à remplir soi-même.
- `archive/` : briefings des jours précédents.
