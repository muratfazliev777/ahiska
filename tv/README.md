# Аура ТВ

Домашний экран без рекламы для телевизоров Xiaomi / Redmi на Android 11 (рассчитан на L75RB-APE).
Ставится поверх прошивки: заводской экран не удаляется, всё откатывается одной командой.

Экран разделён на пять миров. Между ними ходят по стеклянной полке внизу, влево и вправо:

- **Дом**: фотография Турции во весь экран и большие стеклянные часы. Сквозь цифры видно город, минуты перетекают одна в другую. Чайки, лепестки тюльпанов, туман, рябь на воде; время и погода для Канта
- **Кино**: полукруг афиш в глубину. Свои фильмы с USB и из памяти телевизора, бесплатная классика и мультфильмы из Internet Archive, официальные каналы киностудий
- **Эфир**: шкала настройки, как у радиоприёмника. Канал под стрелкой сразу играет на весь экран за стеклом. Каналы берутся из потоков самих телекомпаний; молчащие скрываются, проверка раз в три часа
- **Приложения**: рой круглых капель, которые расступаются вокруг выбранной
- **Телевизор**: входы HDMI, настройки, заводской экран

Слева на полке закреплены любимые приложения: от «Дома» до первого одно нажатие влево.

| Кнопка | Что делает |
|---|---|
| Влево, вправо | Листают |
| Вверх или ОК на полке | Войти в мир |
| Вниз или Назад | Вернуться на полку; Назад на полке ведёт в «Дом» |
| ОК | Открыть |
| Долгое ОК на приложении | Закрепить, поставить первым, скрыть, удалить |
| Вверх в «Кино» и «Эфире» | Следующий раздел |

В плеере влево и вправо перематывают на 10 секунд, ОК ставит на паузу. На каналах вверх и вниз переключают.

## Установка

PowerShell на компьютере в одной сети с телевизором, в папке с `tv.ps1` и `AuraTV.apk`:

```powershell
powershell -ExecutionPolicy Bypass -File .\tv.ps1 -Ip 192.168.0.103
```

| Пункт | Что делает |
|---|---|
| 1 | Бэкап: APK всех приложений, настройки, личные файлы |
| 2 | Ставит или обновляет Аура ТВ (без бэкапа сначала сделает его) |
| 3 | Выключает службы рекламы и статистики |
| 4 | Возвращает всё как было и удаляет Аура ТВ |
| 5 | Включает или выключает фильтр рекламы AdGuard DNS |

Бэкап не содержит образ прошивки и данные внутри приложений (входы в аккаунты): без root телевизор их не отдаёт.

При включённом AdGuard DNS имена сайтов, которые открывает телевизор, видит AdGuard, а не провайдер.
Рекламу внутри роликов YouTube такой фильтр не убирает.

## Сборка

Нужны JDK 17+ и Android SDK 35: `gradle assembleRelease`.

- Каналы: `app/src/main/assets/channels.json`, фильмы: `films.json`, фотографии: `photos/photos.json`.
- Фон, стекло, часы и живую картинку канала рисует `Scene.java` на OpenGL ES 3, шейдеры в `assets/shaders`.
- Каждый мир — отдельный класс (`HomeWorld`, `CinemaWorld`, `TunerWorld`, `BubbleWorld`), полка внизу — `Dock`.
- Афиши: `assets/posters`. В `films.json` поле `art` указывает файл, `still` означает кадр, из которого афиша собирается на месте.

## Фотографии

Все снимки из Wikimedia Commons, обрезаны до 16:9 и уменьшены. Обрезанные версии доступны на условиях тех же лицензий.

| Место | Автор и лицензия |
|---|---|
| Стамбул, Мечеть Сулеймание вечером | [Diego Delso, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Mezquita_de_Solimán,_Estambul,_Turquía,_2024-09-28,_DD_147-149_HDR.jpg) |
| Анталия, Пляж Капуташ | [Alexander van Loon, CC BY-SA 2.0](https://commons.wikimedia.org/wiki/File:Kaputaş_Plajı_%28with_D5100%29.jpg) |
| Трабзон, Монастырь Сумела | [Hamdigumus, CC0](https://commons.wikimedia.org/wiki/File:Sümela_Manastırı_2014-3.jpg) |
| Карадениз, Замок Зилькале, горы у Чёрного моря | [Arif miletli, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Zil_Kale'de_sonbahar_renkleri.jpg) |
| Стамбул, Двор Голубой мечети | [Benh LIEU SONG (Flickr), CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Blue_Mosque_Courtyard_Dusk_Wikimedia_Commons.jpg) |
| Анталия, Пляж Коньяалты | [Esginmurat, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Falezlerden_Antalya_Konyaaltı_Plajına_doğru_bir_görünüm.jpg) |
| Трабзон, Озеро Узунгёль в тумане | [Caglasenn, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Trabzon_uzungöl_cami.jpg) |
| Карадениз, Лодка на озере Карагёль | [Oytun Babür Özen, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Small_boat_on_the_foggy_lake.jpg) |
| Стамбул, Голубая мечеть на закате | [Moonik, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Exterior_of_Sultan_Ahmed_I_Mosque_in_Istanbul,_Turkey_002.jpg) |
| Анталия, Старая гавань | [Mike like0708, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Antalya_bay_west.jpg) |
| Трабзон, Озеро Узунгёль | [Siraj Almogrby, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Trabzon_,_Uzungöl_Lake_,_By_%22_Siraj_Almogarbe_%22.jpg) |
| Карадениз, Озеро Карагёль, Борчка | [Endersenkaya, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Borcka_in_Watercolour_01.jpg) |
| Стамбул, Паром у причала Каракёй | [Arild Vågen, CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Karaköy_Mars_2013_02.jpg) |
| Анталия, Горы Тавр над заливом | [Dosseman, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Antalya_View_across_the_bay_in_2012_91.jpg) |
| Трабзон, Чёрное море у Фароза | [Sezer Şahin, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Faroz,_Trabzon.jpg) |
| Карадениз, Лето на Карагёле | [Alperertubey, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Borçka_Karagöl'de_Kayık_Sefası.jpg) |

## Афиши

Из Wikimedia Commons и Internet Archive, обрезаны и уменьшены.

| Фильм | Автор и лицензия |
|---|---|
| Космическая прачечная, афиша | [Andy Goralczyk and the Blender Foundation, CC BY 4.0](https://commons.wikimedia.org/wiki/File:CosmosLaundromatPoster.jpg) |
| Синтел, афиша | [Blender Foundation, CC BY 3.0](https://commons.wikimedia.org/wiki/File:Sintel_poster.jpg) |
| Стальные слёзы, афиша | [Blender Foundation, CC BY 3.0](https://commons.wikimedia.org/wiki/File:Tos-poster.png) |
| Большой Бак Банни, афиша | [Blender Foundation, CC BY 3.0](https://commons.wikimedia.org/wiki/File:Big_buck_bunny_poster_big.jpg) |
| Каминандес: Ламы-друзья, кадр | [Blender Foundation, CC BY 4.0](https://commons.wikimedia.org/wiki/File:Blender_Foundation_-_Caminandes_-_Episode_3_-_Llamigos_-_Koro_and_Oti_share_more_food_to_eat_at_night.png) |
| Каминандес: Драма ламы, кадр | [Pablo Vazquez, Beorn Leonard, and Francesco Siddi. Music and Sound by Jan Morgenstern, CC BY 3.0](https://commons.wikimedia.org/wiki/File:Caminandes-_Llama_Drama_-_Short_Movie.ogv) |
| Мечта слонов, афиша | [Bassam Kurdali, Andy Goralczyk, and the Blender Foundation, CC BY 4.0](https://commons.wikimedia.org/wiki/File:ElephantsDreamPoster.jpg) |
| Броненосец «Потёмкин», афиша | [общественное достояние](https://commons.wikimedia.org/wiki/File:Vintage_Potemkin.jpg) |
| Стачка, кадр | [Internet Archive](https://archive.org/details/strike1925), фильм в общественном достоянии |
| Аэлита, кадр | [Internet Archive](https://archive.org/details/aelita-queen-of-mars-1924_202506), фильм в общественном достоянии |
| Человек с киноаппаратом, кадр | [Dziga Vertov, общественное достояние](https://commons.wikimedia.org/wiki/File:Man_with_a_Movie_Camera_by_Dziga_Vertov.jpg) |
| Генерал, афиша | [United Artists Corporation, общественное достояние](https://commons.wikimedia.org/wiki/File:The_General_%281926%29_-_Movie_Poster_2.png) |
| Пароходный Билл, афиша | [общественное достояние](https://commons.wikimedia.org/wiki/File:Steamboat_bill_poster.jpg) |
| Полицейские, афиша | [общественное достояние](https://commons.wikimedia.org/wiki/File:Cops_1922_poster.jpg) |
| Одна неделя, афиша | [общественное достояние](https://commons.wikimedia.org/wiki/File:Buster_keaton_one_week_poster.jpg) |
| Иммигрант, афиша | [Mutual Film, общественное достояние](https://commons.wikimedia.org/wiki/File:CC_The_Immigrant_1917.JPG) |
| Искатель приключений, афиша | [Mutual Film Corporation, общественное достояние](https://commons.wikimedia.org/wiki/File:The_Adventurer_%28film%29.jpg) |
| Скетинг-ринк, афиша | [Mutual Film Corporation, общественное достояние](https://commons.wikimedia.org/wiki/File:The_Rink_%28poster%29.jpg) |
| Затерянный мир, афиша | [First National Pictures, общественное достояние](https://commons.wikimedia.org/wiki/File:The_Lost_World_%281925%29_-_film_poster.jpg) |
| Знак Зорро, афиша | [общественное достояние](https://commons.wikimedia.org/wiki/File:FairbanksMarkofZorro.jpg) |
| Железная маска, афиша | [United Artists, общественное достояние](https://commons.wikimedia.org/wiki/File:Ironmaskposter.jpg) |
| Багдадский вор, афиша | [Anton Grot, общественное достояние](https://commons.wikimedia.org/wiki/File:The_Thief_of_Bagdad_%281924%29_-_film_poster.jpg) |
| Носферату, кадр | [F. W. Murnau, общественное достояние](https://commons.wikimedia.org/wiki/File:Max_Schreck_as_Count_Orlok_in_Nosferatu_–_Eine_Symphonie_des_Grauens_%281922%29.jpg) |
| Призрак оперы, афиша | [Universal Pictures, общественное достояние](https://commons.wikimedia.org/wiki/File:The_Phantom_of_the_Opera_%281925_film%29.jpg) |

Шрифт: [Inter](https://rsms.me/inter/), SIL Open Font License 1.1.
