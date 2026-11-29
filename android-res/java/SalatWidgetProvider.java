package ma.family.salat;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;

/** Home-screen widget: next prayer (Arabic), live countdown, today's 5 times, streak. Data comes from the app (SalatWidgetPlugin). */
public class SalatWidgetProvider extends AppWidgetProvider {
    static final String TICK = "ma.family.salat.WIDGET_TICK";
    static final String[] KEYS = {"Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"};
    static final String[] AR = {"الفجر", "الظهر", "العصر", "المغرب", "العشاء"};
    static final String[] DZ = {"Sbe7", "Dohr", "3asr", "Lmaghrib", "L3cha"};
    static final int[] TIMES = {R.id.w_t0, R.id.w_t1, R.id.w_t2, R.id.w_t3, R.id.w_t4};
    static final int[] NAMES = {R.id.w_n0, R.id.w_n1, R.id.w_n2, R.id.w_n3, R.id.w_n4};

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) { refresh(ctx); }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        if (TICK.equals(intent.getAction())) refresh(ctx);
    }

    static long at(String date, String hm) {
        String[] d = date.split("-"), t = hm.split(":");
        Calendar c = Calendar.getInstance();
        c.set(Integer.parseInt(d[0]), Integer.parseInt(d[1]) - 1, Integer.parseInt(d[2]), Integer.parseInt(t[0]), Integer.parseInt(t[1]), 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    static void refresh(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, SalatWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.salat_widget);
        SharedPreferences prefs = ctx.getSharedPreferences("salat_widget", Context.MODE_PRIVATE);
        String raw = prefs.getString("data", null);
        long now = System.currentTimeMillis(), wake = now + 30 * 60000L;
        try {
            if (raw == null) throw new IllegalStateException("no data");
            JSONObject o = new JSONObject(raw);
            v.setTextViewText(R.id.w_city, o.optString("city", ""));
            v.setTextViewText(R.id.w_streak, o.optString("streak", ""));
            JSONArray days = o.getJSONArray("days");
            String today = String.format(Locale.US, "%tF", Calendar.getInstance());
            JSONObject td = days.getJSONObject(0);
            for (int i = 0; i < days.length(); i++) if (today.equals(days.getJSONObject(i).getString("date"))) td = days.getJSONObject(i);
            int nk = -1; long next = 0; String nDate = null, nTime = null;
            outer:
            for (int i = 0; i < days.length(); i++) {
                JSONObject d = days.getJSONObject(i);
                for (int k = 0; k < 5; k++) {
                    long t = at(d.getString("date"), d.getString(KEYS[k]));
                    if (t > now) { nk = k; next = t; nDate = d.getString("date"); nTime = d.getString(KEYS[k]); break outer; }
                }
            }
            JSONArray names = o.optJSONArray("names");
            v.setTextViewText(R.id.w_left, o.optString("left", "BA9I"));
            for (int i = 0; i < 5; i++) {
                if (names != null) v.setTextViewText(NAMES[i], names.optString(i, DZ[i]));
                boolean hi = nk == i && today.equals(nDate);
                v.setTextViewText(TIMES[i], td.getString(KEYS[i]));
                v.setTextColor(TIMES[i], hi ? 0xFFE9C46A : 0xFFE8EDF2);
                v.setTextColor(NAMES[i], hi ? 0xFFE9C46A : 0xFF8FA3AD);
            }
            if (nk >= 0) {
                boolean fri = nk == 1 && atDay(next) == Calendar.FRIDAY;
                v.setTextViewText(R.id.w_ar, fri ? "الجمعة" : AR[nk]);
                v.setTextViewText(R.id.w_next, (fri ? o.optString("friday", "Jumu3a") : names != null ? names.optString(nk, DZ[nk]) : DZ[nk]) + " · " + (today.equals(nDate) ? o.optString("today", "lyoum") : o.optString("tomorrow", "ghedda")) + " " + nTime);
                if (Build.VERSION.SDK_INT >= 24) {
                    v.setChronometer(R.id.w_count, SystemClock.elapsedRealtime() + (next - now), null, true);
                    v.setChronometerCountDown(R.id.w_count, true);
                }
                wake = next + 1000;
            }
        } catch (Exception e) {
            v.setTextViewText(R.id.w_ar, "Salat");
            v.setTextViewText(R.id.w_next, "7ell l-app mrra wa7da");
        }
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        mgr.updateAppWidget(ids, v);
        // wake up right after the next prayer to show the following one
        Intent tick = new Intent(ctx, SalatWidgetProvider.class).setAction(TICK);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 7, tick, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
            if (exact) am.setExact(AlarmManager.RTC, wake, pi); else am.set(AlarmManager.RTC, wake, pi);
        }
    }

    static int atDay(long millis) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(millis);
        return c.get(Calendar.DAY_OF_WEEK);
    }
}
