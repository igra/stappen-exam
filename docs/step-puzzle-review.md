# Новые задачи StepsExam: Stap 1–5

Предложение для проверки до слияния. Данные в этом PR не меняют опубликованный сайт.

| Stap | Заменяем | Добавляем | Задач в банке после изменений |
|---:|---:|---:|---:|
| 1 | 12 | 0 | 72 |
| 2 | 2 | 4 | 100 |
| 3 | 3 | 3 | 87 |
| 4 | 2 | 5 | 89 |
| 5 | 3 | 2 | 86 |

## Границы изменений

- Экзамен по-прежнему содержит 15 задач; квоты тем и подтем, проходной балл и правила проверки хода не меняются.
- Новая тема Stap 4 «Стратегия пешечных окончаний» добавлена только в тренировку. В экзамен она не попадает.
- Названия Stap 1 на EN/RU уточнены: две атакующие фигуры против одной цели. В базе ключ темы остался прежним.
- Темы определены по [официальным памяткам](https://www.stappenmethode.nl/en/material/download). Позиции из памяток и их тексты не копировались.
- Источник позиций помечен ниже: [Lichess CC0](https://database.lichess.org/#puzzles) либо отдельно составленная позиция. Рейтинги авторских задач — ориентир редактора, а не измеренный рейтинг Lichess.
- Это подборка новых задач, а не заявление о полном покрытии программы. Шесть старых задач Stap 4 «Ферзь против пешки» и обработка их альтернативных выигрышей в этот PR не входят.

## Что проверять

1. Соответствует ли решение названию темы и уровню, а не просто оценке движка.
2. Нет ли другого хода, который достигает той же цели, но сайт ошибочно отклонит.
3. Сохранились ли тема и подтема при каждой замене; нет ли дублей игровых позиций.
4. В Stap 1 ученик вводит только первое взятие. Ответ и завершающее взятие приведены в пояснении, чтобы показать работу второй фигуры.

## Новые позиции и решения

### Stap 1

| Вместо | Новая задача | Тема | Ходы ученика и ответы | Зачем эта позиция |
|---|---|---|---|---|
| 01o70 | [1aISz](https://lichess.org/training/1aISz) | fork1 | 17. Nxd5 | Фигуры с c3 и d2 атакуют d5; защищает только фигура на b7. Первое взятие правильной фигурой выигрывает размен: Nxd5 Bxd5 Qxd5. Начать с Qxd5 хуже. |
| 09RCH | [1BWuq](https://lichess.org/training/1BWuq) | fork1 | 22. Rxf7 | Фигуры с f2 и c4 атакуют f7; защищает только фигура на f8. Первое взятие правильной фигурой выигрывает размен: Rxf7 Rxf7 Qxf7. Начать с Qxf7 хуже. |
| 09XtO | [08lfj](https://lichess.org/training/08lfj) | fork1 | 14...Bxe5 | Фигуры с d6 и e8 атакуют e5; защищает только фигура на f4. Первое взятие правильной фигурой выигрывает размен: Bxe5 Bxe5 Qxe5. Начать с Qxe5 хуже. |
| 04f43 | [3QJhj](https://lichess.org/training/3QJhj) | fork1 | 18. Bxf4 | Фигуры с c1 и e4 атакуют f4; защищает только фигура на e6. Первое взятие правильной фигурой выигрывает размен: Bxf4 Nxf4 Qxf4. Начать с Qxf4 хуже. |
| 032NX | [0fEuq](https://lichess.org/training/0fEuq) | fork1 | 13...Nxe5 | Фигуры с c6 и e7 атакуют e5; защищает только фигура на c4. Первое взятие правильной фигурой выигрывает размен: Nxe5 Nxe5 Qxe5. Начать с Qxe5 хуже. |
| 09Lts | [0cy3C](https://lichess.org/training/0cy3C) | fork1 | 20...Rxd6 | Фигуры с c6 и e7 атакуют d6; защищает только фигура на d1. Первое взятие правильной фигурой выигрывает размен: Rxd6 Rxd6 Qxd6. Начать с Qxd6 хуже. |
| 04KbO | [04ZrX](https://lichess.org/training/04ZrX) | fork1 | 34. Rxd5 | Фигуры с d1 и f3 атакуют d5; защищает только фигура на b7. Первое взятие правильной фигурой выигрывает размен: Rxd5 Bxd5 Qxd5. Начать с Qxd5 хуже. |
| 02yqs | [4YlRN](https://lichess.org/training/4YlRN) | fork1 | 23. Nxd5 | Фигуры с c3 и d1 атакуют d5; защищает только фигура на b7. Первое взятие правильной фигурой выигрывает размен: Nxd5 Bxd5 Rxd5. Начать с Rxd5 хуже. |
| 04zUx | [2yHFR](https://lichess.org/training/2yHFR) | fork1 | 27. Bxd5 | Фигуры с b3 и d1 атакуют d5; защищает только фигура на c6. Первое взятие правильной фигурой выигрывает размен: Bxd5 cxd5 Rxd5. Начать с Rxd5 хуже. |
| 01NVd | [50fAB](https://lichess.org/training/50fAB) | fork1 | 26...Bxf5 | Фигуры с c8 и e5 атакуют f5; защищает только фигура на f3. Первое взятие правильной фигурой выигрывает размен: Bxf5 Rxf5 Qxf5. Начать с Qxf5 хуже. |
| 00BNd | [0feym](https://lichess.org/training/0feym) | fork1 | 38...Nxf6 | Фигуры с g8 и f8 атакуют f6; защищает только фигура на e5. Первое взятие правильной фигурой выигрывает размен: Nxf6 exf6 Rxf6+. Начать с Rxf6+ хуже. |
| 0482f | [5e5yO](https://lichess.org/training/5e5yO) | fork1 | 15...Nxe3 | Фигуры с g4 и e8 атакуют e3; защищает только фигура на f2. Первое взятие правильной фигурой выигрывает размен: Nxe3 fxe3 Rxe3+. Начать с Rxe3+ хуже. |

### Stap 2

| Вместо | Новая задача | Тема | Ходы ученика и ответы | Зачем эта позиция |
|---|---|---|---|---|
| 03X4N | [02Fi0](https://lichess.org/training/02Fi0) | discoveredAttack | 12...Nxd5 13. Bxd5 Bxh4 | 12…Nxd5 без шаха: конь f6 уходит с диагонали, и слон e7 вскрывает нападение на слона h4. После Bxd5 — Bxh4. |
| 02LtW | [02BpP](https://lichess.org/training/02BpP) | discoveredAttack | 22...Nc5 23. Qb1 Qxe7 | 22…Nc5 без шаха: конь нападает на ферзя d3, одновременно открывая линию своего ферзя b7 на слона e7. Qb1 Qxe7. |
| Добавление | [00DPI](https://lichess.org/training/00DPI) | fork | 36. Nf6+ Kg7 37. Nxg4 | Nf6+ одновременно атакует короля g8 и ладью g4; после Kg7 — Nxg4. |
| Добавление | [0ChRE](https://lichess.org/training/0ChRE) | pin | 32. Be6 Kh8 33. Bxf7 | Be6 связывает чёрного ферзя f7 относительно короля g8; после Kh8 — Bxf7. |
| Добавление | [009lk](https://lichess.org/training/009lk) | mateIn2 | 40...Qd1+ 41. Re1 Qxe1# | Qd1+ вынуждает Re1, затем Qxe1#; быстрее мата нет. |
| Добавление | [0CHyU](https://lichess.org/training/0CHyU) | intermezzo | 25...Bb6+ 26. Kh1 Rxa4 | Вместо немедленного Rxa4 с потерей слона на d8, промежуточный Bb6+ спасает слона с темпом, затем Rxa4. |

### Stap 3

| Вместо | Новая задача | Тема | Ходы ученика и ответы | Зачем эта позиция |
|---|---|---|---|---|
| 03DTp | [02dgL](https://lichess.org/training/02dgL) | deflection | 21. Qxf8+ Nxf8 22. Bf6# | Ладья f8 защищает поле f6 по вертикали, конь d7 — прыжком. Qxf8+ снимает ладью и вынуждает Nxf8: конь перестаёт защищать f6, и Bf6# становится возможен. |
| 04HRH | [01hEk](https://lichess.org/training/01hEk) | deflection | 30...Qxg3+ 31. hxg3 Rh1# | Конь g3 держит h1. …Qxg3+ снимает его, hxg3 освобождает h-линию для …Rh1#. На альтернативное Rg2 следует …Qxg2#; «короткий мат» остаётся форсированным. |
| 04e5c | [037lM](https://lichess.org/training/037lM) | deflection | 34. Rg8+ Rxg8 35. Nxf7# | Ладья f8 могла бы взять матующего коня на f7. Rg8+ заставляет …Rxg8, уводя ладью с f-линии: Nxf7#. |
| Добавление | [01z9G](https://lichess.org/training/01z9G) | deflection | 16. Qxc6+ bxc6 17. Ba6# | Пешка b7 могла бы сбить слона с a6. Qxc6+ вынуждает …bxc6, отвлекая пешку, после чего Ba6#. |
| Добавление | [03wxG](https://lichess.org/training/03wxG) | deflection | 25...Be4+ 26. Rxe4 Qf1# | Белая ладья e1 держит f1. …Be4+ вынуждает Rxe4; ладья покидает 1-ю горизонталь и …Qf1# становится возможен. |
| Добавление | [063lr](https://lichess.org/training/063lr) | deflection | 27. Re8+ Rd8 28. Qxb7# | Чёрная ладья d7 защищает b7. Re8+ вынуждает …Rd8 в записанной линии, освобождая b7 для Qxb7#. После альтернативного …Kc7 король сам перекрывает ладье линию d7–b7: Qxb7# или Rxb7#. |

### Stap 4

| Вместо | Новая задача | Тема | Ходы ученика и ответы | Зачем эта позиция |
|---|---|---|---|---|
| Eg6XB | [5BTUc](https://lichess.org/training/5BTUc) | blocking / blocking | 29...Qg2+ 30. Qxg2 Ne2# | …Qg2+ вынуждает Qxg2. Белый ферзь занял единственное потенциальное поле g2; …Ne2#; без белого ферзя на g2 король смог бы уйти туда. Единственная постановка мата в два, единственные ответ и матующий ход, оригинальный тег smotheredMate. |
| 00CMj | [077Dw](https://lichess.org/training/077Dw) | defense4 | 17. Rg1 Qxg1+ 18. Nxg1 | После реального Qh1+ белые отражают шах ходом Rg1 и после Qxg1+ отвечают Nxg1. Вместо пассивного Ng1 белые не только спасаются, но и получают достаточно материала за отражённую атаку. |
| Добавление | [09m4A](https://lichess.org/training/09m4A) | pawnStrategy4 / activateKing | 63. Kf4 Ke6 64. Kg5 Ke5 65. Kxh5 Kf6 66. Kh6 f4 67. gxf4 | Активность короля: Kf4, затем Kg5 и Kxh5. Король входит по флангу, пешки сами пока остаются на месте; Kf2 и прочие альтернативы не выигрывают. |
| Добавление | [09END](https://lichess.org/training/09END) | pawnStrategy4 / outsidePasser | 74. a6 Kc6 75. b5+ | Отдалённая проходная: a6 уходит из-под контроля b6, отвлекает чёрного короля на ферзевый фланг. После Kc6 ход b5+ сохраняет проходную с темпом. |
| Добавление | [1t0tv](https://lichess.org/training/1t0tv) | pawnStrategy4 / protectedPasser | 60. Kd4 Ke6 61. Kc5 d4 62. Kxd4 | Защищённая проходная: a4 прикрывает b5; чёрный король не может взять b5. Kd4, Kc5, Kxd4 используют это, чтобы забрать центральную пешку. Начинать с продвижения b-пешки не выигрывает. |
| Добавление | [3oWeM](https://lichess.org/training/3oWeM) | pawnStrategy4 / zugzwang | 43. h3 f4 44. gxf4 Kh4 45. Kxg6 | Темп и цугцванг: h3, а не h4?, закрывает королю чёрных g4 и оставляет только ходы пешками; h4 допускает …Kg4 и ничью. После …f4 белые берут gxf4 и активизируют короля. |
| Добавление | [0haJU](https://lichess.org/training/0haJU) | pawnStrategy4 / candidateFirst | 50...a5 51. Kf5 a4 52. Ke4 a3 | Правило кандидата: чёрная a-пешка не имеет соперницы на своей вертикали, b-пешка встретит b3. Только …a5 выигрывает (…b4? ничья), затем …a4 и …a3. Пешка b5 поддерживает продвижение на a4. |

### Stap 5

| Вместо | Новая задача | Тема | Ходы ученика и ответы | Зачем эта позиция |
|---|---|---|---|---|
| 0rL3W | [0Z3Vx](https://lichess.org/training/0Z3Vx) | pawnBreakthrough5 / pawnRace | 43...b3 44. g6 b2 45. g7 b1=Q+ | Black drives b3–b2–b1=Q+ while White plays g6–g7; promotion with check wins a crucial tempo. Black king d7 keeps the other white passer c7 under control. Original Lichess CC0 game position and line. |
| 0K9j4 | [0Q1GF](https://lichess.org/training/0Q1GF) | pawnBreakthrough5 / pawnRace | 53. g5 h3 54. Kf3 b4 55. g6 Kxc2 56. g7 h2 57. Kg2 b3 58. g8=Q | Genuine race with several opposing passers: g5–g6–g7–g8=Q succeeds only with Kf3 and Kg2 in time to contain …h3–h2 and …b4–b3. Original Lichess CC0 game position and line. |
| D5gkx | `cur_s5_rvp_king_support` (авторская) | rookVsPawn5 | 32. Ke4 Kg2 33. Rxf3 | Ke4! supports f3 before the rook captures. Immediate Rxf3+ permits Kxf3 and draws. After …Kg2, Rxf3 alone wins. Rating is an editorial estimate. |
| Добавление | `cur_s5_rvp_pawn_king_draw` (авторская) | rookVsPawn5 | 31...Kc2 | …Kc2 is the only draw: its king supports the passer and White’s king is too far. …b1=Q? Rxb1 wins because Kc3 cannot recapture on b1. Illustrative …Kc2 Rc6+ Kb3 Rb6+ Kc3 is not graded because Black has several equally drawing replies to Rc6+. Rating is an editorial estimate. |
| Добавление | [0Bf2G](https://lichess.org/training/0Bf2G) | pawnBreakthrough5 / pawnRace | 54. c5 a2 55. Kb2 a1=Q+ 56. Kxa1 | Optional original Lichess CC0 game position: c5 a2 Kb2 a1=Q+ Kxa1. White elects to advance its own passer before using its king to catch the faster a-pawn. Every graded move is uniquely winning. |

