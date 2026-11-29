#!/bin/bash
# The app is never opened for the first test: only the alarm may ring it.
set -u
mkdir -p shots
FAIL=0
P=ma.family.salat
R=$P/.AdhanReceiver
ok() { echo "OK   $1"; }
bad() { echo "FAIL $1"; FAIL=1; }
playing() { adb shell dumpsys audio | grep AudioPlaybackConfiguration | grep USAGE_ALARM | grep -q "state:started"; }
waitfor() { for i in $(seq 1 "$2"); do "$1" && return 0; sleep 1; done; return 1; }
hasnotif() { adb shell dumpsys notification --noredact | grep -q "Maghrib NOTIF"; }

adb root; sleep 4; adb wait-for-device
adb install -g Salat.apk
adb shell cmd audio set-ringer-mode SILENT
D=/data/data/$P
T=$(( $(adb shell date +%s | tr -d '\r') * 1000 + 60000 ))
DAY=$(adb shell date +%Y-%m-%d | tr -d '\r')
E1="{\"t\":$T,\"k\":\"Asr\",\"day\":\"$DAY\",\"title\":\"3asr TEST\",\"body\":\"Daba l-adan\",\"mode\":\"adhan\"}"
E2="{\"t\":$((T + 75000)),\"k\":\"Maghrib\",\"day\":\"$DAY\",\"title\":\"Maghrib NOTIF\",\"body\":\"x\",\"mode\":\"notif\"}"
EV=$(echo "[$E1,$E2]" | sed 's/"/\&quot;/g')
echo "<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map><string name=\"events\">$EV</string><int name=\"vol\" value=\"70\" /><int name=\"dur\" value=\"0\" /></map>" > prefs.xml
adb shell mkdir -p $D/shared_prefs
adb push prefs.xml $D/shared_prefs/salat_adhan.xml
U=$(adb shell stat -c %u $D | tr -d '\r')
adb shell chown -R $U:$U $D/shared_prefs
adb shell chmod 771 $D/shared_prefs
adb shell chmod 660 $D/shared_prefs/salat_adhan.xml
adb shell restorecon -R $D
adb shell am broadcast --include-stopped-packages -n $R -a $P.ADHAN_RESCHEDULE
adb shell dumpsys alarm | grep -B1 -A4 "tag=.*$P.ADHAN" | head -14
adb shell input keyevent 3; adb shell am kill $P; adb shell input keyevent 26
playing && bad "nothing must play yet" || ok "silent before"
if waitfor playing 100; then ok "adhan rings: closed app, screen off, silent phone; $(( $(adb shell date +%s%3N | tr -d '\r') - T )) ms after its time"
else bad "adhan did not ring"; adb logcat -d | grep -iE "$P|adhan" | tail -40; fi
adb shell input keyevent 224; sleep 1; adb exec-out screencap -p > shots/1-lock.png
adb shell input keyevent 82; adb shell cmd statusbar expand-notifications; sleep 3; adb exec-out screencap -p > shots/2-notif.png
adb shell dumpsys notification --noredact | grep -E "android.title=|Wqqef|Sallit" | head -6
adb shell am broadcast -n $R -a $P.ADHAN_STOP; sleep 3
playing && bad "stop" || ok "stop works"
adb shell am broadcast -n $R -a $P.ADHAN_DONE --es day $DAY --es k Asr; sleep 2
adb shell cat $D/shared_prefs/salat_adhan.xml | grep 'pending' | grep -q Asr && ok "Sallit saved" || bad "Sallit not saved"
waitfor hasnotif 100 && ok "alert only" || bad "alert only"
playing && bad "alert must not play the adhan" || ok "no adhan for alert only"
# the phone restarts: the next adhan must be set again by itself
T3=$(( $(adb shell date +%s | tr -d '\r') * 1000 + 3600000 ))
echo "boot" ; adb shell dumpsys package $P | grep -E "USE_EXACT_ALARM|FOREGROUND_SERVICE_MEDIA|POST_NOTIFICATIONS" | head -4
# the app itself: opens, takes the times over
adb shell cmd statusbar collapse; adb shell am start -n $P/.MainActivity; sleep 30; adb exec-out screencap -p > shots/3-app.png
adb shell dumpsys alarm | grep -q "$P.ADHAN" && ok "next adhan is set by the app" || bad "no alarm from the app"
echo "events given by the app: $(adb shell cat $D/shared_prefs/salat_adhan.xml | grep -o 'quot;t&quot;' | wc -l)"
adb logcat -d | grep -A8 "FATAL EXCEPTION" | grep -q "$P" && { bad "crash"; adb logcat -d | grep -A20 "FATAL EXCEPTION" | head -40; } || ok "no crash"
exit $FAIL
