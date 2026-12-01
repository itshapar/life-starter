#!/usr/bin/env python3
"""Демо-дані LIFE starter: вигадані 30 днів для всіх розділів ядра.

Пише міграцію supabase/migrations/20261102000013_demo_seed.sql з функцією public.demo_seed()
(дні відносні: -1 = вчора) і викликом public.demo_load() у кінці.
Генератор детермінований (сталий seed): той самий запуск дає той самий файл.

  python3 tools/make_seed.py           записати міграцію
  python3 tools/make_seed.py --check   перевірити, що міграція відповідає генератору

Лише стандартна бібліотека. Жодних справжніх імен, сум чи записів: усе вигадане.
"""
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "supabase" / "migrations" / "20261102000013_demo_seed.sql"
DAYS = 30
SEED = 20261102

BREAKFASTS = [
    ("Вівсянка з бананом і горіхами", "вівсянка 60 г, банан, волоські горіхи 15 г, молоко", 480, 15, 16, 70, 8),
    ("Омлет з трьох яєць з сиром", "яйця 3 шт, твердий сир 30 г, хліб цільнозерновий", 520, 32, 32, 24, 3),
    ("Сирники зі сметаною", "сирники 4 шт, сметана 15% 50 г", 560, 34, 22, 52, 1),
    ("Грецький йогурт з гранолою і ягодами", "йогурт 200 г, гранола 40 г, ягоди", 430, 24, 13, 52, 5),
    ("Гречка з яйцем і огірком", "гречка 150 г готової, яйце, огірок", 390, 17, 12, 50, 6),
    ("Тост з авокадо і яйцем пашот", "хліб 2 скибки, авокадо пів, яйця 2 шт", 510, 22, 28, 40, 9),
]
LUNCHES = [
    ("Курка з рисом і овочами", "куряче філе 150 г, рис 150 г готового, броколі", 620, 48, 14, 70, 5),
    ("Борщ зі сметаною і хлібом", "борщ 400 мл, сметана, житній хліб", 450, 18, 16, 56, 8),
    ("Паста з тунцем і томатами", "паста 90 г сухої, тунець 1 банка, томати", 640, 42, 14, 82, 6),
    ("Булгур з індичкою і салатом", "індичка 150 г, булгур 150 г готового, салат з олією", 590, 45, 18, 58, 9),
    ("Суп-пюре з сочевиці і тост", "сочевиця, морква, цибуля, тост", 470, 24, 10, 68, 14),
    ("Боул з лососем і кіноа", "лосось 120 г, кіноа 150 г, едамаме, огірок", 660, 40, 26, 60, 8),
]
DINNERS = [
    ("Запечена риба з картоплею", "хек 200 г, картопля 200 г, салат", 520, 40, 12, 56, 6),
    ("Тушкована яловичина з овочами", "яловичина 150 г, перець, кабачок, гречка", 610, 44, 22, 48, 7),
    ("Салат з куркою і нутом", "курка 120 г, нут 100 г, листя, йогурт", 480, 42, 14, 40, 11),
    ("Котлети з індички і пюре", "котлети 2 шт, пюре 200 г, огірок", 590, 38, 20, 56, 4),
    ("Омлет з овочами і сиром фета", "яйця 3 шт, фета 40 г, шпинат, томати", 440, 30, 30, 10, 3),
    ("Плов з куркою", "рис, курка, морква, цибуля", 650, 34, 20, 80, 4),
]
SNACKS = [
    ("Кефір 1%", "500 мл", 200, 15, 5, 20, 0),
    ("Яблуко і жменя мигдалю", "яблуко, мигдаль 20 г", 210, 5, 11, 25, 6),
    ("Протеїновий батончик", "1 шт", 210, 20, 7, 18, 3),
    ("Сир кисломолочний 5%", "200 г", 240, 32, 10, 6, 0),
    ("Банан", "1 шт", 105, 1, 0, 27, 3),
]
TREATS = [("Піца, два шматки", "маргарита, 2 шматки", 620, 26, 24, 74, 4),
          ("Тістечко до кави", "1 шт", 380, 5, 20, 44, 1)]

NOTES = [
    ("link", "Чому ранкове світло допомагає заснути ввечері", "https://example.com/morning-light",
     "Ранкове денне світло зсуває внутрішній годинник раніше. 10-15 хвилин надворі зранку.", ["сон", "світло"]),
    ("idea", "Готувати дві основи на тиждень, а не сім страв", None,
     "Крупа і білок на 3-4 дні, соуси міняти. Менше часу біля плити в неділю.", ["їжа", "заготовка"]),
    ("quote", "Звички це відсотки на самопокращення", None,
     "Маленькі кроки щодня дають великий результат за рік.", ["звички"]),
    ("link", "Силове тренування на 30 хвилин удома", "https://example.com/home-strength",
     "Присідання, віджимання, тяга з гумкою, планка. Три кола.", ["спорт"]),
    ("note", "Список продуктів, які тримаються без холодильника", None,
     "Гречка, булгур, консервований тунець, нут, горіхи, сухофрукти, хлібці.", ["їжа", "світло"]),
    ("video", "Як дихати, щоб швидше заснути", "https://example.com/breathing",
     "Видих довший за вдих: 4 секунди вдих, 6-8 видих, 5 хвилин.", ["сон"]),
    ("article", "Скільки білка потрібно, щоб зберегти м'язи на дефіциті", "https://example.com/protein",
     None, ["їжа", "вага"]),
    ("idea", "Телефон заряджати в коридорі, а не біля ліжка", None,
     "Менше скролу перед сном і вранці.", ["сон", "екран"]),
    ("book", "Книжка про глибоку роботу", None, "Прочитати розділ про ритуали початку дня.", ["робота"]),
    ("link", "Розтяжка для спини на 10 хвилин", "https://example.com/back-stretch", None, ["спорт"]),
]

DIARY = [
    ("Нормальний старт тижня", "Ліг вчасно і зранку не довелось себе витягати з ліжка. Прогулявся до кав'ярні пішки, "
     "голова ясна. Ввечері хотілось залипнути в телефон, але поставив його заряджатись у коридорі.", "спокійно"),
    ("Важкий день", "Багато дзвінків, обід пропустив і ввечері з'їв більше, ніж треба. Висновок простий: "
     "обід на роботу треба брати з собою.", "втомлено"),
    ("Заготовка", "Зварив гречку і булгур, запік курку на три дні, нарізав овочі. Пішло півтори години, "
     "зате до середи можна не думати про їжу.", "добре"),
    ("Без світла", "Світла не було майже весь вечір. Їв холодне з контейнерів, читав з ліхтариком і ліг раніше, "
     "ніж зазвичай. Несподівано добре виспався.", "нормально"),
    ("Тренування", "Перше силове за тиждень. Важко, але після нього настрій кращий на весь вечір.", "бадьоро"),
    ("Захворів", "Горло і температура. Нічого не планую, багато води і сну.", "погано"),
    ("Прогулянка", "Вийшов на годину в парк без навушників. Кроків вистачило на всю денну норму.", "добре"),
    ("Підсумки тижня", "Сон став рівнішим, але вечори досі розтягуються. Наступного тижня пробую лягати на 15 хвилин раніше.", "спокійно"),
    ("Гості", "Довга вечеря з друзями, ліг пізно. Не шкодую, але завтра буде важкий ранок.", "радісно"),
    ("Тихий вихідний", "Нічого не робив і це було потрібно. Трохи почитав, приготував суп.", "спокійно"),
]

SUMMARIES_GOOD = ["Рівний день: вчасно встав, нормально поїв, увечері прогулянка.",
                  "Добрий день: тренування після роботи і ранній відбій.",
                  "Спокійний вихідний, багато руху і домашня їжа."]
SUMMARIES_MIXED = ["Робота з'їла день, але їжа була записана і кроків вистачило.",
                   "Зранку бадьоро, увечері засидівся за екраном.",
                   "Добре поїв, але майже не рухався."]
SUMMARIES_BAD = ["Важкий день: мало сну, пропущений обід і пізній відбій.",
                 "Захворів, день минув у ліжку."]

DREAMS = [("Потяг, що не зупиняється", "Їхав потягом через незнайоме місто і не міг знайти свою станцію.", "neutral", "medium", ["дорога"]),
          ("Політ над морем", "Летів низько над водою, було спокійно і тепло.", "good", "high", ["політ", "море"]),
          ("Запізнення на іспит", "Шукав аудиторію і запізнювався, хоча іспит давно склав.", "bad", "low", ["тривога"])]


def hm(minutes):
    minutes %= 24 * 60
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def build():
    rnd = random.Random(SEED)
    extra = random.Random(SEED + 1)   # окремий генератор для доданих полів, щоб решта демо не змінилась
    seed = {k: [] for k in ("meals", "checkins", "summaries", "health", "sleep", "habit_marks",
                            "path_days", "calendar", "notes", "diary", "dreams")}
    weight = 84.6
    sick = {-12, -11}
    bad = {-19}
    nopower = {-7}
    diary_days = sorted(rnd.sample(range(-DAYS, 0), len(DIARY)))
    note_days = sorted(rnd.sample(range(-DAYS, 0), len(NOTES)))
    dream_days = sorted(rnd.sample(range(-DAYS, 0), len(DREAMS)))

    for d in range(-DAYS, 0):
        trend = (d + DAYS) / DAYS          # 0 на початку, 1 вчора: звички поступово кращають
        dow = d % 7                         # умовний день тижня, лише для різноманітності
        ill = d in sick

        # сон: d = день пробудження
        bed = 23 * 60 + 50 - int(40 * trend) + rnd.randint(-35, 55) + (60 if dow == 5 else 0)
        wake = 7 * 60 + 25 - int(20 * trend) + rnd.randint(-25, 40) + (50 if dow in (5, 6) else 0) + (60 if ill else 0)
        dur = (wake + 24 * 60 - bed) % (24 * 60) / 60
        awake = round(rnd.uniform(0.15, 0.45), 2)
        total = round(dur - awake, 2)
        deep = round(total * rnd.uniform(0.13, 0.2), 2)
        rem = round(total * rnd.uniform(0.18, 0.25), 2)
        core = round(total - deep - rem, 2)
        if rnd.random() > 0.06:   # кілька ночей без годинника
            seed["sleep"].append({"d": d, "start": hm(bed), "wake": hm(wake), "total": total,
                                  "deep": deep, "rem": rem, "core": core, "awake": awake})

        # кроки, енергія, вправи, пульс по годинах
        target_steps = 3000 if ill else int(rnd.gauss(6500 + 3500 * trend, 2200))
        target_steps = max(1800, min(17000, target_steps))
        hours = list(range(max(7, wake // 60), 23))
        weights = [rnd.random() + (1.5 if h in (8, 13, 18, 19) else 0) for h in hours]
        wsum = sum(weights)
        workout = (not ill) and rnd.random() < 0.25 + 0.25 * trend
        morning_move = (not ill) and rnd.random() < 0.35 + 0.4 * trend
        for h, w in zip(hours, weights):
            steps = int(target_steps * w / wsum)
            if steps > 30:
                seed["health"].append({"m": "step_count", "d": d, "h": h, "q": steps, "u": "count"})
                if steps > 150:
                    seed["health"].append({"m": "apple_stand_hour", "d": d, "h": h, "q": 1, "u": "count"})
                seed["health"].append({"m": "active_energy", "d": d, "h": h, "q": round(steps * 0.19 + rnd.uniform(5, 25), 1), "u": "kJ"})
            hr = int(rnd.gauss(74, 6) + (18 if (workout and h == 19) else 0))
            seed["health"].append({"m": "heart_rate", "d": d, "h": h, "q": hr, "u": "count/min",
                                   "data": {"Min": hr - rnd.randint(8, 15), "Max": hr + rnd.randint(10, 30)}})
        if morning_move:
            seed["health"].append({"m": "apple_exercise_time", "d": d, "h": max(7, wake // 60), "mi": 30,
                                   "q": rnd.randint(10, 18), "u": "min"})
        if workout:
            seed["health"].append({"m": "apple_exercise_time", "d": d, "h": 19, "q": rnd.randint(32, 55), "u": "min"})
            seed["health"].append({"m": "active_energy", "d": d, "h": 19, "mi": 30, "q": round(rnd.uniform(900, 1500), 1), "u": "kJ"})
        seed["health"].append({"m": "resting_heart_rate", "d": d, "h": 6, "q": rnd.randint(56, 62) + (9 if ill else 0), "u": "count/min"})
        for h in (3, 12, 21):
            seed["health"].append({"m": "heart_rate_variability", "d": d, "h": h, "q": round(rnd.gauss(46, 8), 1), "u": "ms"})
        if not ill:
            seed["health"].append({"m": "time_in_daylight", "d": d, "h": 13, "q": extra.randint(10, 35) + int(40 * trend), "u": "min"})
        seed["health"].append({"m": "respiratory_rate", "d": d, "h": 4, "q": round(rnd.uniform(13.5, 15.5), 1), "u": "count/min"})
        meditated = (not ill) and rnd.random() < 0.2 + 0.35 * trend
        if meditated:
            seed["health"].append({"m": "mindful_minutes", "d": d, "h": 21, "mi": 40, "q": rnd.choice([5, 7, 10]), "u": "min"})

        # вага раз на 2-3 дні вранці
        weight -= rnd.uniform(0.02, 0.11)
        if d % 3 != 1 and rnd.random() < 0.6:
            kg = round(weight + rnd.uniform(-0.35, 0.35), 2)
            seed["health"].append({"m": "weight_body_mass", "d": d, "h": 7, "mi": 40, "q": kg, "u": "kg"})
            fat = round(21.5 - 1.5 * trend + rnd.uniform(-0.4, 0.4), 1)
            seed["health"].append({"m": "body_fat_percentage", "d": d, "h": 7, "mi": 40, "q": fat, "u": "%"})
            seed["health"].append({"m": "lean_body_mass", "d": d, "h": 7, "mi": 40, "q": round(kg * (1 - fat / 100), 2), "u": "kg"})
            seed["health"].append({"m": "body_mass_index", "d": d, "h": 7, "mi": 40, "q": round(kg / 1.82 ** 2, 1), "u": "count"})

        # їжа: кілька днів без записів (так буває)
        if rnd.random() > 0.1:
            day_meals = [("breakfast", BREAKFASTS, wake + rnd.randint(20, 70)),
                         ("lunch", LUNCHES, 13 * 60 + rnd.randint(-30, 60)),
                         ("dinner", DINNERS, 19 * 60 + rnd.randint(-20, 70))]
            if rnd.random() < 0.6:
                day_meals.append(("snack", SNACKS, 16 * 60 + rnd.randint(-40, 40)))
            if rnd.random() < 0.15 and not ill:
                day_meals.append(("snack", TREATS, 20 * 60 + rnd.randint(0, 90)))
            for meal, pool, t in day_meals:
                if ill and meal == "lunch":
                    continue
                title, items, kcal, p, f, c, fib = rnd.choice(pool)
                k = rnd.uniform(0.9, 1.15)
                seed["meals"].append({"d": d, "t": hm(t), "meal": meal, "title": title, "items": items,
                                      "homemade": pool is not TREATS, "kcal": round(kcal * k), "protein": round(p * k),
                                      "fat": round(f * k), "carbs": round(c * k), "fiber": fib})
            seed["meals"].append({"d": d, "t": hm(wake + 15), "meal": "drink", "title": "Кава з молоком", "items": "250 мл",
                                  "homemade": True, "kcal": 60, "protein": 3, "fat": 3, "carbs": 5, "fiber": 0,
                                  "fluid_ml": 250, "caffeine_mg": 90})
            for i in range(rnd.randint(3, 6)):
                seed["meals"].append({"d": d, "t": hm(wake + 90 + i * 150 + rnd.randint(0, 40)), "meal": "drink",
                                      "title": "Вода 300 мл", "homemade": True, "kcal": 0, "protein": 0, "fat": 0,
                                      "carbs": 0, "fiber": 0, "fluid_ml": 300})

        # чек-іни
        mood = max(1, min(10, int(rnd.gauss(6 + 1.2 * trend, 1.3)) - (3 if ill else 0)))
        if rnd.random() > 0.12:
            seed["checkins"].append({"d": d, "kind": "morning", "mood": mood, "energy": max(1, min(10, mood + rnd.randint(-2, 1))),
                                     "sleep_quality": max(1, min(10, int(total + rnd.randint(-2, 1)))),
                                     "bedtime": hm(bed), "wake_time": hm(wake)})
        if rnd.random() > 0.15:
            habits = {"exercise": morning_move or workout, "meditation": meditated}
            if dow == 0 and rnd.random() < 0.7:
                habits["mealprep"] = True
            note = rnd.choice([None, None, None, "Засидівся за телефоном після 23:00.", "Гарна прогулянка ввечері.",
                               "Багато роботи, мало руху.", "Ліг би раніше, якби не серіал."])
            seed["checkins"].append({"d": d, "kind": "evening", "mood": max(1, min(10, mood + rnd.randint(-1, 2))),
                                     "energy": max(1, min(10, mood + rnd.randint(-3, 0))), "note": note, "habits": habits})

        if rnd.random() < 0.7:
            pool, tone = (SUMMARIES_BAD, "bad") if (ill or mood <= 4) else \
                         (SUMMARIES_GOOD, "good") if mood >= 7 else (SUMMARIES_MIXED, "mixed")
            hl = [x for x in (f"{target_steps:,} кроків".replace(",", " ") if target_steps >= 8000 else None,
                              "тренування" if workout else None, "медитація" if meditated else None) if x]
            seed["summaries"].append({"d": d, "summary": rnd.choice(pool), "tone": tone, "hl": hl})

        if rnd.random() < 0.3 + 0.2 * trend:
            seed["habit_marks"].append({"d": d, "key": "reading", "value": True})

    for d in sorted(sick):
        seed["path_days"].append({"d": d, "mode": "sick", "note": "Застуда"})
    for d in bad:
        seed["path_days"].append({"d": d, "mode": "bad", "note": None})
    for d in nopower:
        seed["path_days"].append({"d": d, "mode": "nopower", "note": "Вимкнення світла ввечері"})

    seed["calendar"] = [{"d": 12, "e": 18, "title": "Відпустка в горах", "kind": "trip"},
                        {"d": 26, "e": None, "title": "Здача великого проєкту", "kind": "deadline"},
                        {"d": 40, "e": None, "title": "Новий рік", "kind": "holiday"}]

    for d, (kind, title, url, body, tags) in zip(note_days, NOTES):
        done = rnd.random() < 0.6
        seed["notes"].append({"d": d, "t": hm(rnd.randint(9 * 60, 22 * 60)), "kind": kind, "title": title, "url": url,
                              "author": None, "body": body, "summary": body if (done and body) else None, "tags": tags,
                              "status": "done" if done else "new"})
    for d, (title, body, mood) in zip(diary_days, DIARY):
        seed["diary"].append({"d": d, "title": title, "body": body, "mood": mood})
    for d, (title, summary, tone, recall, themes) in zip(dream_days, DREAMS):
        seed["dreams"].append({"d": d, "title": title, "summary": summary, "tone": tone, "recall": recall, "themes": themes})
    return seed


def render(seed):
    body = json.dumps(seed, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    assert "$seed$" not in body and "$json$" not in body
    counts = ", ".join(f"{k} {len(v)}" for k, v in seed.items())
    return (
        "-- LIFE starter: демо-дані (згенеровано tools/make_seed.py, руками не правити).\n"
        f"-- Вигадані {DAYS} днів: {counts}.\n"
        "-- Дні відносні: d = -1 це вчора від дня завантаження. Прибрати: select public.demo_clear();\n\n"
        "create or replace function public.demo_seed()\n"
        "returns jsonb\n"
        "language sql immutable\n"
        "set search_path = ''\n"
        "as $seed$\n"
        f"  select $json${body}$json$::jsonb;\n"
        "$seed$;\n\n"
        "revoke all on function public.demo_seed() from public, anon, authenticated;\n\n"
        "-- Одразу після установки в базі демо, щоб дашборд і бот було видно в роботі.\n"
        "select public.demo_load();\n"
    )


def main():
    text = render(build())
    if "--check" in sys.argv:
        ok = OUT.exists() and OUT.read_text(encoding="utf-8") == text
        print("Демо-міграція актуальна" if ok else "Демо-міграція застаріла: запусти python3 tools/make_seed.py")
        sys.exit(0 if ok else 1)
    OUT.write_text(text, encoding="utf-8")
    print(f"Записано {OUT.relative_to(ROOT)} ({len(text) // 1024} КБ)")


if __name__ == "__main__":
    main()
