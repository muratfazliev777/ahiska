# Аура ТВ

Домашний экран без рекламы для телевизоров Xiaomi / Redmi на Android 11 (рассчитан на L75RB-APE).
Ставится поверх прошивки: заводской экран не удаляется, всё откатывается одной командой.

- Жидкое стекло: панели и плитки преломляют живой фон, фокус перетекает между ними как капля
- 16 фотографий Турции с движением: чайки, лепестки тюльпанов, туман, рябь на воде
- Избранное, все приложения, входы HDMI, настройки; время и погода для Канта
- Фильмы с USB-накопителя и из памяти телевизора, со своим плеером и запоминанием места
- Бесплатные каналы из потоков самих телекомпаний. Молчащие каналы скрываются сами, проверка раз в три часа
- Бесплатная классика кино и мультфильмы из Internet Archive, без рекламы
- Долгое нажатие ОК на плитке: избранное, порядок, скрыть, удалить

В плеере: влево и вправо перематывают на 10 секунд, ОК ставит на паузу. На каналах вверх и вниз переключают.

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
- Фон и стекло рисует `Scene.java` на OpenGL ES 3, шейдеры в `assets/shaders`.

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

Шрифт: [Inter](https://rsms.me/inter/), SIL Open Font License 1.1.
