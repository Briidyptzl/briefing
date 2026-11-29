#!/data/data/com.termux/files/usr/bin/bash
# Lancé par Tasker (plugin Termux:Tasker) à l'arrêt de l'alarme.
# À copier dans ~/.termux/tasker/ (voir TELEPHONE.md).
cd "$HOME/briefing/telephone" || exit 1
termux-wake-lock
node reveil.js reveil >> journal.log 2>&1
termux-wake-unlock
