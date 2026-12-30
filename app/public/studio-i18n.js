(()=>{'use strict';
const entries=`
Без раздела|No section
Название нового раздела|New section name
Новый раздел…|New section…
Раздел|Section
Группировка в библиотеке, без перемещения файлов.|Organizes the library without moving files.
РАБОЧЕЕ ПРОСТРАНСТВО|WORKSPACE
Файлы, контекст и навыки ваших проектов в одном месте.|Your project files, context and skills in one place.
Видимые проекты|Visible projects
Опишите сцену и укажите длительность 1–10 с, размер и FPS (4–24) прямо в запросе.|Describe the scene and specify duration (1–10 s), dimensions and FPS (4–24) directly in the prompt.
Параметры ролика|Video settings
Сцен: |Scenes: 
Голос: |Voice: 
сек.|s
Работа завершена не полностью. Готовые файлы сохранены.|The request completed partially. Available files have been saved.
Работа завершена не полностью.|The request completed partially.
Не все этапы завершились.|Some steps did not finish.
Ответ готов|Answer ready
Задача выполнена. Подробности ниже.|Task complete. Details below.
Как выполнено|How it was done
Как выполнено · есть замечания|How it was done · notes
Синхронизация недоступна|Sync unavailable
Подключение к общей истории…|Connecting to shared history…
Сохраняем общую историю…|Saving shared history…
История сохранена; проверьте папки чатов|History saved; check chat folders
История сохранена; часть старых вложений недоступна|History saved; some older attachments are unavailable
История синхронизирована|History synced
После завершения диалога|After the conversation finishes
Проверка истории…|Checking history…
Объединение изменений…|Merging changes…
Не сохранено · повторить|Not saved · retry
Повторная синхронизация…|Resyncing…
Локальный диалог · без облачных запросов|Local conversation · no cloud requests
Онлайн-диалог · отправка после подтверждения|Online conversation · confirm before sending
Проект: |Project: 
 файлов| files
Архив · |Archive · 
Нет установленных языковых моделей.|No language models installed.
Запрос можно повторить вручную.|You can retry the request manually.
Не удалось выполнить|Unable to complete
Команда моделей|Model team
Быстрая аналитика|Quick analysis
Быстрый|Fast
Качество|Quality
Тяжёлый|Heavy
Эксперимент|Experimental
Пользовательская|Custom
Доступна|Available
Загрузка не завершена|Download incomplete
Запуск проверен|Verified
Открываем Studio|Opening Studio
Проверяем связь с Studio и восстанавливаем экран.|Connecting to Studio and restoring your workspace.
Повторить подключение|Retry connection
Ввести другой ключ|Use another key
Для работы Studio необходимо разрешить JavaScript.|Enable JavaScript to use Studio.
Система|System
Тема оформления|Appearance theme
Оформление|Appearance
Как в Windows|Like Windows
Светлая|Light
Тёмная|Dark
STUDIO HOST · ЛОКАЛЬНАЯ СРЕДА|STUDIO HOST · LOCAL ENVIRONMENT
Твои модели.|Your models.
Твой компьютер.|Your computer.
Твои модели. Твой компьютер.|Your models. Your computer.
Диалоги, программирование, изображения и файлы в одном рабочем пространстве на твоём ПК.|Chats, coding, images and files in one workspace on your PC.
Локальные вычисления|Local processing
Защищённый доступ|Secure access
Локальный доступ|Local access
ПОДКЛЮЧЕНИЕ|CONNECT
Вход в Studio|Sign in to Studio
Введите ключ доступа, чтобы подключиться к своей рабочей среде.|Enter your access key to connect to your workspace.
Ключ доступа|Access key
Запомнить вход на этом устройстве|Remember sign-in on this device
Введите ключ|Enter access key
Подключиться|Connect
Ключ не отображается. Модели и вычисления находятся на сервере Studio.|Your key is hidden. Models and processing stay on the Studio server.
Локальная студия|Local studio
Разделы Studio|Studio sections
Главная|Home
ГЛАВНАЯ|HOME
Инструменты|Tools
РАБОТА|WORKSPACE
Чат и код|Chat & code
Проекты|Projects
Агент|Agent
Плановые задачи|Scheduled tasks
Браузерный / настольный компаньон|Browser / desktop companion
Файлы|Files
Хуки и веб|Hooks & web
Онлайн AI|Online AI
МЕДИА|MEDIA
Изображения|Images
Улучшение фото|Photo enhancement
Озвучка|Text to speech
Текст с фото|Image to text
Речь в текст|Speech to text
Распознавание речи|Speech recognition
Видео|Video
Плавность видео|Video smoothing
СИСТЕМА|SYSTEM
Персонажи|Characters
Руководство|Guide
Модели|Models
Устройства|Devices
Очередь и ПК|Queue & PC
Проверка сервера|Checking server
STUDIO HOST · ЛОКАЛЬНО|STUDIO HOST · LOCAL
Выйти из Studio|Sign out of Studio
Выйти|Sign out
Подключение|Connecting
Ресурсы сервера|Server resources
Видеопамять|Video memory
ОЗУ|RAM
Память компьютера|System memory
Доступный каталог|Available catalog
Очередь|Queue
Состояние сервера|Server status
Задачи|Jobs
Аналитика|Analytics
Модель|Model
Скопировано|Copied
Закрыть уведомление|Dismiss notification
Отмена|Cancel
Подтвердить|Confirm
Статическая сфера|Static sphere
НЕЙРОННАЯ ВСЕЛЕННАЯ|NEURAL UNIVERSE
ЗИМНЯЯ ВСЕЛЕННАЯ|WINTER UNIVERSE
ВЕСЕННЯЯ ВСЕЛЕННАЯ|SPRING UNIVERSE
ЛЕТНЯЯ ВСЕЛЕННАЯ|SUMMER UNIVERSE
ОСЕННЯЯ ВСЕЛЕННАЯ|AUTUMN UNIVERSE
1 320 частиц|1,320 particles
Перетащи для вращения|Drag to rotate
Солнце: переход · дважды по планете: возврат|Sun: switch · double-click planet: return
Вращай пальцем|Swipe to rotate
РАБОТА С AI-АССИСТЕНТОМ|WORK WITH AI ASSISTANT
От задачи до файла, не выходя из Studio|From task to file, without leaving Studio
Модель по умолчанию для новых чатов|Default model for new chats
Изменить модель новых чатов|Change model for new chats
Модель новых чатов сохранена.|Default chat model saved.
Модель новых чатов|Default chat model
Продолжить последний диалог|Continue last conversation
Перейти к агенту|Open agent
Чат, код и медиа. Локальные вычисления и файлы остаются на компьютере со Studio.|Chat, code and media. Local processing and files stay on the computer running Studio.
Начать диалог|Start a conversation
Каталог моделей|Model catalog
Закрыть|Close
Доступные папки|Available folders
Текущая папка|Current folder
Поиск файлов|Search files
Сортировка файлов|Sort files
Обновить список файлов|Refresh file list
Сохранить результат|Save result
Выбрать папку|Select folder
Открыть|Open
Загружаем предпросмотр…|Loading preview…
Повторить|Retry
Убрать файл|Remove file
Ctrl+V или перетащите файл|Ctrl+V or drop a file
Разделы файлов|File sections
Файлы всегда под рукой|Files at your fingertips
Поиск файла|Search for a file
Файлы для загрузки|Files to upload
Загрузка списка файлов…|Loading file list…
Файл готов к скачиванию|File ready to download
Свернуть|Collapse
Загрузка результата…|Loading result…
Повторить загрузку|Retry download
Позиция воспроизведения|Playback position
Аудио недоступно|Audio unavailable
Скачать|Download
Скачать файл на это устройство|Download file to this device
Сохранить на ПК, где работает Studio|Save to the PC running Studio
Сохранить файл в папку проекта|Save file in project folder
В проекте|In project
Общая история хранится на сервере Studio.|Shared history is stored on the Studio server.
Веб-источники|Web sources
Часть контекста пропущена|Some context was omitted
Продолжить ответ|Continue response
Действия с чатом|Chat actions
Закрыть действия|Close actions
Проект чата|Chat project
Закрыть выбор проекта|Close project picker
Переместить чат|Move chat
Получение проектов…|Loading projects…
Переместить|Move
Удалить чат?|Delete chat?
История чатов|Chat history
Обновить историю|Refresh history
Поиск диалогов|Search conversations
Создать обычный чат|Create a regular chat
Новый чат|New chat
Ничего не найдено.|Nothing found.
Диалоги|Conversations
Название чата|Chat title
Сохранить|Save
Выбор модели|Choose model
Локальные и подключённые онлайн-модели|Local and connected online models
Закрыть выбор модели|Close model picker
Поиск модели|Search models
Модели диалога|Conversation models
Нет подходящих моделей.|No matching models.
Онлайн-модели|Online models
Действия с текущим чатом|Current chat actions
Закрыть историю|Close history
Ваши диалоги|Your conversations
Сообщения диалога|Conversation messages
Спросите что-нибудь…|Ask anything…
Сообщение|Message
Изображение или текстовый файл|Image or text file
Глубокий анализ|Deep analysis
Режим работы|Work mode
Enter — отправить · Shift+Enter — новая строка|Enter to send · Shift+Enter for a new line
Безопасный режим локальных моделей|Local model safety mode
Защита: вкл.|Safety: on
Защита: выкл.|Safety: off
Остановить генерацию|Stop generation
Отправить сообщение|Send message
Закрыть сообщение|Dismiss message
Повторить запрос|Retry request
Убрать веб-источники|Remove web sources
Напишите запрос или вставьте изображение / файл|Write a prompt or paste an image / file
Показать поле ввода|Show input
Медиа и подсказки|Media and suggestions
ПРОСМОТР|PREVIEW
Закрыть просмотр|Close preview
Уменьшить|Zoom out
Увеличить|Zoom in
Сбросить масштаб|Reset zoom
Назад|Back
Далее|Next
Показать все|Show all
Остановить|Stop
Удалить запись|Delete recording
Записать с микрофона|Record from microphone
До 10 минут · до 20 МБ|Up to 10 minutes · up to 20 MB
Локальная обработка|Local processing
01 / НАСТРОЙКИ|01 / SETTINGS
Ожидание|Waiting
Открыть результат на весь экран|Open result in full screen
02 / ПРЕДПРОСМОТР|02 / PREVIEW
Результат|Result
Восстановить запрос из истории|Restore request from history
Без исходника|Without source
Язык распознавания|Recognition language
Язык озвучки|Speech language
Режим озвучки|Speech mode
Быстрый режим LCM|Fast LCM mode
Случайный|Random
Дополнительные параметры|Advanced parameters
Сила изменения исходного фото|Source image transformation strength
Взять параметры|Use parameters
Открыть изображение на весь экран|Open image in full screen
Выберите интеллект под задачу|Choose a model for your task
МОДЕЛЕЙ ДОСТУПНО|MODELS AVAILABLE
Поиск модели, например Qwen|Search models, e.g. Qwen
Тип модели|Model type
Доступность|Availability
Выбор по задаче и ресурсам|Choose by task and resources
Нет моделей по выбранным фильтрам.|No models match these filters.
Проверено|Verified
Без подтверждённого прогона|No verified run
Код|Code
Текст|Text
Визуал|Visual
Голос|Voice
Агенты|Agents
Обновить|Refresh
Изменить|Edit
Удалить|Delete
Скопировать|Copy
Создать|Create
Отправить|Send
Скрыть|Hide
Показать|Show
Готово|Done
Добавить|Add
Название|Name
Проект|Project
Новый проект|New project
Ваши проекты|Your projects
Общие правила|General rules
Правила и навыки|Rules & skills
Навыки проекта|Project skills
ДЛЯ ВСЕХ ЧАТОВ|FOR ALL CHATS
ТОЛЬКО В ПРОЕКТЕ|PROJECT ONLY
Импорт файла|Import file
Название навыка|Skill name
Сохранить правила|Save rules
Сохранить навыки|Save skills
Загрузить сохранённые|Load saved
Перенести ранее сохранённый навык|Transfer a previously saved skill
Эти навыки сохранены как шаблоны и не применяются автоматически.|These skills are saved as templates and are not applied automatically.
Выберите проект.|Select a project.
Навыки применяются только в чатах выбранного проекта.|Skills apply only to chats in the selected project.
Правила сохранены|Rules saved
Навыки проекта сохранены|Project skills saved
Проекты по устройствам|Projects by device
Только на этом устройстве. Файлы и история сохраняются.|Only on this device. Files and history remain saved.
Получаем проекты…|Loading projects…
Новый чат проекта|New project chat
Открыть чат|Open chat
Открыть в агенте|Open in agent
ЛИЧНАЯ БИБЛИОТЕКА / ВАШ ПК|PERSONAL LIBRARY / YOUR PC
Общие файлы|Shared files
Переносите файлы между телефоном, ноутбуком и ПК. Всё остаётся в отдельной папке вашей локальной студии.|Transfer files between your phone, laptop and PC. Everything stays in a dedicated local Studio folder.
Добавить файлы|Add files
СОХРАНЕНИЕ НА ПК|SAVE TO PC
Категория загрузки|Upload category
Куда сохранять|Save location
Перетащите файлы сюда|Drop files here
Или нажмите «Выбрать файлы» · одинаковые имена не перезаписываются|Or choose files · duplicate names are not overwritten
На телефоне — выберите фото или видео; на ПК можно вставить Ctrl+V|On mobile, choose a photo or video; on PC, paste with Ctrl+V
Библиотека|Library
ФАЙЛЫ ВАШЕГО ПК|YOUR PC FILES
Название категории|Category name
Сортировка|Sort
Загрузка библиотеки…|Loading library…
НАЗВАНИЕ|NAME
КАТЕГОРИЯ|CATEGORY
РАЗМЕР / ДАТА|SIZE / DATE
Категория создана|Category created
Подготовка загрузки…|Preparing upload…
После текущего|After current
ДОСТУП / МОИ УСТРОЙСТВА|ACCESS / MY DEVICES
Studio на всех твоих устройствах|Studio on all your devices
Как подключиться|How to connect
Текущий адрес|Current address
Скопировать адрес|Copy address
Адрес скопирован|Address copied
Ключи и настройка|Keys and setup
Основной ключ Studio|Primary Studio key
Секретные данные|Sensitive data
Ключи устройств|Device keys
Добавить ключ провайдера|Add provider key
Ключи API онлайн-моделей|Online model API keys
Загружаем список…|Loading list…
Новый ключ устройства|New device key
Отозвать|Revoke
Доступ отозван|Access revoked
Встроенные хуки|Built-in hooks
ИСТОЧНИКИ|SOURCES
Исследование в интернете|Web research
Тип исследования|Research type
Поисковый запрос|Search query
Источник|Source
Источник поиска|Search source
Публичная HTTPS-ссылка|Public HTTPS link
КОНТЕКСТ МОДЕЛИ|MODEL CONTEXT
Выбранные источники|Selected sources
Прочитать страницу|Read page
Копировать ссылку|Copy link
Публичные веб-источники|Public web sources
API-ключ провайдера|Provider API key
Провайдер|Provider
Свой ID модели|Custom model ID
Ключ API|API key
Текст запроса|Prompt text
Прикрепить текст локально|Attach text locally
Ваш запрос|Your request
Задача|Task
Правила и инструкции агента|Agent rules and instructions
Ответ|Response
Имя нового файла|New file name
Быстрый запрос спутнику|Quick request to companion
Закрыть меню персонажа|Close character menu
Что нужно сделать?|What should I do?
Запрос локальной модели|Local model prompt
Персонаж Studio|Studio character
Ваш персонаж|Your character
Локальное защищённое хранилище|Secure local storage
Показывать персонажа поверх разделов|Show character over sections
Галерея встроенных образов|Built-in character gallery
Сохранить настройки|Save settings
Загрузка персонажей…|Loading characters…
Создать персонажа с AI|Create a character with AI
Имя персонажа|Character name
Интерактивные данные|Interactive data
Уравнения и функции|Equations and functions
Применить формулу|Apply formula
Удалить функцию|Remove function
3D график|3D chart
Закрыть 3D|Close 3D
Сохранено|Saved
Только изменения|Changes only
Изменения|Changes
Графики и таблицы|Charts and tables
Проверь идею на графике|Explore your idea in a chart
Загрузить таблицу или описание|Upload a table or description
Формула y|Formula y
Начало X|X start
Конец X|X end
Данные или формула|Data or formula
ИНТЕРАКТИВНАЯ ПОВЕРХНОСТЬ · 3D|INTERACTIVE SURFACE · 3D
Уравнение поверхности|Surface equation
Построить|Plot
Сброс вида|Reset view
Медиа и параметры|Media and parameters
Поиск голосов|Search voices
Голоса не найдены.|No voices found.
Назад к инструментам|Back to tools
Не предлагать для этого запроса|Do not suggest for this request
Закрыть подсказки|Close suggestions
Нет готового варианта|No suggestion available
Пропустить|Skip
Локальная проверка орфографии|Local spellcheck
Чат|Chat
Закреплённые|Pinned
Архив|Archive
Архивные чаты|Archived chats
Закрепить|Pin
Открепить|Unpin
Архивировать|Archive
Восстановить|Restore
Переименовать|Rename
Выйти без сохранения изменений?|Sign out without saving changes?
Выключить безопасный режим?|Turn off safety mode?
 · недостаточно ОЗУ| · insufficient RAM
Файл результата недоступен|Result file unavailable
Скопировать поручение|Copy instructions
Шаблон поручения скопирован|Instruction template copied
Загрузить на ПК|Upload to PC
Сохранить на ПК|Save to PC
Распознанный текст изображения (OCR)|Recognized image text (OCR)
В проект|To project
Открыть в Проводнике Studio|Open in Studio Explorer
Ключ управления ПК|PC control key
История|History
Файл|File
С ПК|From PC
Веб|Web
Свернуть поле ввода|Hide input
Выбрать все завершённые на странице|Select all completed on this page
Снять выбор|Clear selection
Удалить из истории|Remove from history
Удалить и с Studio|Delete from Studio as well
Удалить скачанные копии|Delete downloaded copies
Страницы истории|History pages
Предыдущая страница истории|Previous history page
Следующая страница истории|Next history page
03 / ЗАДАЧИ|03 / JOBS
Снять ожидание|Stop waiting
Завершаем запись…|Finishing recording…
Не удалось завершить запись.|Could not finish recording.
Разрешите браузеру доступ к микрофону.|Allow the browser to access your microphone.
Идёт запись.|Recording.
Запись приостановлена.|Recording paused.
Коэффициент увеличения|Upscale factor
Размер и формат|Size and format
Seed / начальное число|Seed / initial number
Что исключить|What to exclude
Исходное фото (необязательно)|Source image (optional)
PNG, JPEG или WebP · до 20 МБ|PNG, JPEG or WebP · up to 20 MB
Не удалось создать новый чат.|Could not create a new chat.
Генерация выполняется на локальном ПК.|Generation runs on the local PC.
Восстановить запрос из истории?|Restore request from history?
Открыть инструмент|Open tool
Состояние установки и журнал|Installation status and log
Получение состояния…|Loading status…
Добавить локальную модель|Add local model
Найденная локальная модель|Discovered local model
Краткое назначение (необязательно)|Short description (optional)
Минимум свободной ОЗУ, ГиБ|Minimum free RAM, GiB
Минимум свободной ОЗУ (ГиБ)|Minimum free RAM (GiB)
Добавить в каталог|Add to catalog
Обновить список|Refresh list
Найденные модели|Discovered models
Описание|Description
Загрузить из Ollama|Download from Ollama
Отменить|Cancel
Имя модели в Ollama|Ollama model name
Загрузка весов модели|Downloading model weights
Установить новую текстовую модель|Install a new text model
Имя или тег в Ollama|Name or tag in Ollama
Проверяем локальные модели…|Checking local models…
Выберите найденную модель|Choose a discovered model
РАБОЧАЯ СЕССИЯ|WORK SESSION
История задач|Job history
Новая задача|New job
Последние задания|Recent jobs
Запусков пока нет.|No jobs yet.
От запроса до результата|From request to result
Модель агента|Agent model
Получение списка проектов…|Loading projects…
Задание агента|Agent task
Публичный веб-поиск|Public web search
Публичная тема поиска|Public search topic
Публичная ссылка (необязательно)|Public link (optional)
Запустить агента|Run agent
01 / ЗАДАЧА|01 / TASK
Настройка агента|Agent setup
Модель с инструментами|Model with tools
Контекст проекта|Project context
Ваше задание|Your task
Персонажи агентов|Agent characters
02 / РЕЗУЛЬТАТ|02 / RESULT
Выполнение|Running
Журнал инструментов|Tool log
Источники|Sources
Режим аналитики|Analysis mode
Быстрый подбор|Quick selection
Глубокий конвейер|Deep pipeline
Приоритет|Priority
Файлы проекта|Project files
Получение файлов…|Loading files…
Нет доступных текстовых файлов.|No text files available.
Подобрать и выполнить|Select and run
Только подобрать|Select only
01 / НАСТРОЙКА|01 / SETUP
Задание|Task
02 / ПРОГРЕСС|02 / PROGRESS
Выполнение задачи|Task progress
Скачать .md|Download .md
Итог|Summary
Фазы вычисления|Compute phases
Время этапа|Phase duration
Токены вход|Input tokens
Токены выход|Output tokens
Ток/мин генерации|Generation tokens/min
Статистика задачи|Job statistics
В очереди|Queued
Всего|Total
Ток/мин работы|Processing tokens/min
Выбрать файлы|Choose files
Название новой категории|New category name
Категория|Category
Найти по имени…|Search by name…
Определить автоматически|Detect automatically
Без категории|No category
Обновляем список файлов…|Refreshing file list…
Причины пропуска|Reasons skipped
Например, мой ноутбук|For example, my laptop
Название устройства|Device name
Тип|Type
Не удалось получить сведения об устройствах.|Could not load device info.
Пока нет дополнительных устройств.|No additional devices yet.
Устройство обновлено|Device updated
Отозвать ключ устройства?|Revoke device key?
Только по запросу|Only on request
Контекст, не команды|Context, not commands
Найти|Search
Прочитать URL|Read URL
Wikipedia · статьи|Wikipedia · articles
Прочитать|Read
0 из 4|0 of 4
Очистить|Clear
Убрать|Remove
Ссылка скопирована|Link copied
Не удалось скопировать ссылку|Could not copy link
Ищем в публичных источниках…|Searching public sources…
API-ключ|API key
Добавить модель|Add model
Введите ключ API.|Enter an API key.
Подключить ключ|Connect key
Ключ отключён.|Key disconnected.
Отключить|Disconnect
Обновить список бесплатных|Refresh free models
Напишите вопрос для выбранной модели…|Write a question for the selected model…
Отправить запрос|Send request
Очистить черновик?|Clear draft?
Очистить черновик|Clear draft
Очистить историю?|Clear history?
Очистить историю|Clear history
Копировать|Copy
Скачать текст|Download text
Запрос отправляется…|Sending request…
Каталог готов.|Catalog ready.
Цель, требования, контекст|Goal, requirements, context
Правила агента / AGENTS.md / инструкции|Agent rules / AGENTS.md / instructions
Выберите проект|Choose project
Скачать комплект?|Download package?
Собрать локальный ZIP|Build local ZIP
Перенести текст?|Transfer text?
Перенести текст в Онлайн AI|Transfer text to Online AI
Копировать задачу и правила|Copy task and rules
Сохранить результат?|Save result?
Файл сохранён.|File saved.
Сохранить новый файл|Save new file
Подключить Онлайн AI?|Connect Online AI?
Передать запрос внешнему AI?|Send request to external AI?
Настроить|Configure
Предпросмотр|Preview
Имя|Name
Образ|Appearance
Настройки образа|Appearance settings
Расположение|Position
Размер|Size
Вернуть положение|Reset position
Удалить персонажа?|Delete character?
Удалить персонажа|Delete character
Убрать AI-дизайн?|Remove AI design?
Убрать AI-дизайн|Remove AI design
Анимации и аватары|Animations and avatars
Убрать изображение?|Remove image?
Предпросмотр недоступен|Preview unavailable
Текстовая модель|Text model
Онлайн-модель|Online model
Форма|Shape
Стиль|Style
Основной цвет|Primary color
Акцент|Accent
Размер на экране|Screen size
Пожелания к образу|Appearance preferences
Источник генерации|Generation source
Сгенерировать|Generate
Останавливаем генерацию…|Stopping generation…
Персонаж сохранён.|Character saved.
Сохранить нового персонажа|Save new character
Таблица|Table
Показать ответ|Show answer
Дальше|Next
Знаю|I know
Скачать Markdown|Download Markdown
Визуализация в чате|Chat visualization
Функция|Function
Данные CSV|CSV data
Карточки|Cards
Сравнить код|Compare code
План|Plan
Файл больше 150 КБ|File exceeds 150 KB
Убрать навык|Remove skill
Загружаем навыки проекта…|Loading project skills…
Сохраняем навыки…|Saving skills…
Навыки сохранены в этом проекте.|Skills saved in this project.
Скрыть все|Hide all
Все проекты|All projects
Авто|Auto
Вкл.|On
Выкл.|Off
Разделы|Sections
Разделы диалога|Conversation sections
Диктовка|Dictation
Диктовка: вставить распознанный текст|Dictation: insert recognized text
Отменить диктовку|Cancel dictation
Приостановить запись|Pause recording
Остановить диктовку и показать текст|Stop dictation and show text
Остановить диктовку, распознать и отправить|Stop dictation, recognize and send
Локальный сервер|Local server
Сервер доступен|Server online
GPU недоступен|GPU unavailable
Выполняется задача|Job running
Нет связи|Disconnected
ГБ|GB
МБ|MB
КБ|KB
Б|B
 протестировано| verified
светлая|light
тёмная|dark
Сейчас: |Now: 
Тема: |Theme: 
 · сейчас | · currently 
Ресурсы ПК|PC resources
Показать ресурсы ПК|Show PC resources
Свернуть ресурсы ПК|Hide PC resources
Состояние локальной системы|Local system status
Открыть каталог моделей|Open model catalog
Открыть очередь задач|Open job queue
Чем могу помочь?|How can I help?
Ну что, за что берёмся?|So, what are we working on?
Есть задачка с подвохом?|Got a tricky problem?
Какая сегодня затея?|What's today's idea?
Сегодня что-нибудь изобретаем?|Inventing something today?
Что будем разбирать по косточкам?|What shall we break down today?
У тебя идея, у меня время.|You've got an idea. I've got time.
Начнём с простого или сразу с невозможного?|Start simple, or go straight for the impossible?
Что сегодня не даёт покоя?|What's on your mind today?
Всё по плану или как обычно?|Going to plan, or improvising as usual?
План есть или импровизируем?|Got a plan, or shall we improvise?
Что сегодня победим: баги или лень?|What are we beating today: bugs or procrastination?
Куда заведёт этот чат?|Where will this chat take us?
С чего начнём этот сюжет?|How shall we start this story?
Какую загадку разгадываем?|What mystery are we solving?
Есть что-то, о чём давно хотел спросить?|Anything you've been meaning to ask?
Что сегодня должно стать понятнее?|What shall we make clearer today?
Уже есть идея или пока только подозрения?|Got an idea, or just a hunch?
Давай разберёмся.|Let's figure it out.
Какой хаос будем приводить в порядок?|What chaos are we putting in order?
Что у нас на повестке?|What's on the agenda?
Сделаем сложное чуть проще?|Shall we make the complicated a little simpler?
Время для хороших вопросов.|Time for some good questions.
Что будем чинить, создавать или выяснять?|What are we fixing, creating or figuring out?
Что если сегодня придумать что-то новое?|What if we dream up something new today?
Есть задача? Уже интересно.|Got a task? I'm interested already.
Начинай с любой мысли.|Start with any thought.
Сегодня работаем или философствуем?|Working or philosophizing today?
Мысль есть. Осталось её поймать.|There's an idea. Let's catch it.
Устроим мозговой штурм?|Shall we brainstorm?
Что задумал на этот раз?|What have you got in mind this time?
Здесь можно спросить даже странное.|Even strange questions are welcome here.
Давай проверим, что из этого выйдет.|Let's see where this leads.
Открываем следующую главу?|Starting the next chapter?
Что расследуем на этот раз?|What are we investigating this time?
В чём сегодня будем разбираться?|What are we figuring out today?
Есть что улучшить?|Anything to improve?
Ну, рассказывай.|Go on, tell me.
С чего начинается хороший план?|What makes a good plan?
Нужна идея или уже решение?|Need an idea or a solution?
Попробуем разобраться без магии?|Shall we figure it out without magic?
Ну что, снова придумаем себе работу?|So, shall we find ourselves some work again?
Самое время задать тот самый вопрос.|Now's the time to ask that question.
Я тут. Даже кофе не нужен.|I'm here. Don't even need coffee.
Придумал что-нибудь интересное?|Thought of anything interesting?
Так, какой у нас следующий эксперимент?|So, what's our next experiment?
Есть задача на пять минут… или до утра?|Five-minute task… or an all-nighter?
Пустой чат. Полно возможностей.|An empty chat. Endless possibilities.
Любопытство приветствуется.|Curiosity is welcome.
Что сегодня построим?|What are we building today?
НОВОГОДНЯЯ ВСЕЛЕННАЯ|NEW YEAR UNIVERSE
ЦВЕТУЩАЯ ВСЕЛЕННАЯ|BLOOMING UNIVERSE
ВСЕЛЕННАЯ С ТЕПЛОМ|A UNIVERSE OF WARMTH
ПРАЗДНИЧНАЯ ВСЕЛЕННАЯ|CELEBRATION UNIVERSE
ВСЕЛЕННАЯ МУЖЕСТВА|UNIVERSE OF COURAGE
ВСЕЛЕННАЯ ПОБЕДЫ|VICTORY UNIVERSE
ПРОБУЖДЕНИЕ ВЕСНЫ|SPRING AWAKENING
КОСМИЧЕСКОЕ ВОЗРОЖДЕНИЕ|COSMIC REBIRTH
Разлёт · сборка|Burst · regroup
Сжатие · восстановление|Compression · recovery
Орбитальный импульс|Orbital pulse
Спутник · осколки|Satellite · fragments
Переход к солнцу|Switching to the sun
Возвращение к планете|Returning to the planet
Солнечная вспышка · сборка|Solar flare · regroup
Солнечное сжатие · восстановление|Solar compression · recovery
Солнечная система · дважды по планете|Solar system · double-click planet
 частиц · | particles · 
 спутника| satellites
Недоступно|Unavailable
Выполняется|Running
Останавливается|Stopping
Ошибка|Error
Отменено|Cancelled
Сохранение результата…|Saving result…
Без проекта|No project
Все инструменты|All tools
Инструмент|Tool
Выберите группу для диалога.|Choose a group for the conversation.
Нет установленных моделей с инструментами|No installed models with tools
Модуль недоступен.|Module unavailable.
Инструмент пока недоступен.|Tool currently unavailable.
Развернуть|Expand
Выбрать модель|Select model
Подключить онлайн AI|Connect online AI
Онлайн · |Online · 
 (не установлен)| (not installed)
Задача остановлена|Job stopped
Чаты проекта|Project chats
Проекты скрыты на этом устройстве.|Projects are hidden on this device.
Создайте проект в библиотеке.|Create a project in the library.
Янтарь|Amber
Нефрит|Jade
Метеорит|Meteorite
Осколок|Shard
Сначала новые|Newest first
Сначала старые|Oldest first
По имени А–Я|Name A–Z
По имени Я–А|Name Z–A
Сначала большие|Largest first
Сначала маленькие|Smallest first
Безопасный режим локальных моделей включён|Local model safety mode enabled
Безопасный режим локальных моделей выключен|Local model safety mode disabled
. Для следующих локальных запросов; правила онлайн-провайдеров не меняются.|. Applies to future local requests; online provider rules are unchanged.
Интерактивная нейронная вселенная. Нажмите центр для разлёта, край для сжатия, спутник для осколков, орбитальную метку для импульса, солнце для перехода к нему, дважды нажмите малую планету для возврата. Перетаскивайте сферу для вращения всей системы или спутник для его отдельного вращения. Клавиатура: пробел — разлёт, Enter — сжатие, стрелки — вращение, G — смена вида.|Interactive neural universe. Click the center to scatter, an edge to compress, a satellite to fragment, an orbital label to pulse, the sun to switch and double-click the planet to return. Drag the sphere or a satellite to rotate. Keyboard: Space to scatter, Enter to compress, arrows to rotate, G to change view.
`;
const dictionary=new Map(entries.trim().split('\n').map(line=>line.split('|')));
let language='en', configured=false, state='pending';
const original=[];const byId=id=>document.getElementById(id);
function t(text){return language==='en'&&typeof text==='string'?(dictionary.get(text)||text):text;}
function captureStatic(){const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const node=walker.currentNode;if(node.parentElement?.closest('script,style,noscript,dialog'))continue;const value=node.nodeValue,trimmed=value.trim();if(dictionary.has(trimmed))original.push({node,value,trimmed});}for(const node of document.querySelectorAll('[title],[aria-label],[placeholder]'))for(const attr of ['title','aria-label','placeholder']){const value=node.getAttribute(attr);if(dictionary.has(value))original.push({node,attr,value});}}
function setLanguage(next){language=next==='ru'?'ru':'en';document.documentElement.lang=language;for(const item of original){if(item.attr){if(item.node.isConnected)item.node.setAttribute(item.attr,t(item.value));}else if(item.node.isConnected)item.node.nodeValue=item.value.replace(item.trimmed,t(item.trimmed));}const pill=byId('studio-language');if(pill){pill.hidden=false;pill.querySelector('[data-language-name]').textContent=language==='ru'?'Русский':'English';pill.title=state==='unavailable'?'Language settings unavailable. Reload Studio to retry.':state==='pending'?'The Studio owner must choose the installation language first.':language==='ru'?'Язык установки Studio. После выбора не изменяется.':'Studio installation language. Locked after selection.';pill.setAttribute('aria-label',pill.title);pill.dataset.configured=String(configured);}document.dispatchEvent(new CustomEvent('studio:languagechange',{detail:{language,configured}}));}
function choose(api){return new Promise(resolve=>{const dialog=document.createElement('dialog');dialog.id='studio-language-dialog';dialog.className='studio-language-dialog';dialog.setAttribute('aria-labelledby','studio-language-title');dialog.innerHTML=`<div class="studio-language-emblem" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg></div><div class="studio-language-eyebrow">LOCAL AI STUDIO / FIRST SETUP</div><h2 id="studio-language-title">Make Studio yours.</h2><p>Choose the language for your workspace, generated folders and documentation. This choice applies to all your connected devices and is made only once.</p><form><fieldset><legend>Select your language</legend><label class="studio-language-option"><input type="radio" name="studio-language" value="en" checked><span class="studio-language-code">EN</span><span><strong>English</strong><small>English interface and files</small></span><i></i></label><label class="studio-language-option"><input type="radio" name="studio-language" value="ru"><span class="studio-language-code">RU</span><span><strong>Русский</strong><small>Интерфейс и файлы на русском</small></span><i></i></label></fieldset><p class="studio-language-hint">Your existing files and conversations will not be overwritten.</p><p class="studio-language-error" role="alert" hidden></p><button class="studio-language-confirm" type="submit">Continue <span aria-hidden="true">→</span></button></form>`;document.body.append(dialog);dialog.addEventListener('cancel',e=>e.preventDefault());dialog.showModal();const form=dialog.querySelector('form'),submit=form.querySelector('button'),error=form.querySelector('[role=alert]');form.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled)return;const idleButton=submit.innerHTML;submit.disabled=true;submit.setAttribute('aria-busy','true');submit.innerHTML='Preparing Studio <span class="studio-language-spinner" aria-hidden="true"></span>';error.hidden=true;try{const selected=new FormData(form).get('studio-language');let result;try{result=await api('/language',{method:'POST',body:JSON.stringify({language:selected})});}catch(ex){result=await api('/language');if(!result?.configured)throw ex;}if(!result?.configured||!['en','ru'].includes(result.language))throw Error('Studio did not confirm the language. Please try again.');configured=true;state='locked';setLanguage(result.language);dialog.close();window.StudioModalMotion.remove(dialog);resolve();}catch(ex){error.hidden=false;error.textContent='Could not save your language. Please try again.';submit.disabled=false;submit.removeAttribute('aria-busy');submit.innerHTML=idleButton;}});});}
async function initialize(api){let data;try{data=await api('/language',{signal:AbortSignal.timeout(10000)});}catch{configured=false;state='unavailable';setLanguage('en');return;}if(!data||typeof data.configured!=='boolean'){configured=true;state='locked';setLanguage('ru');return;}if(data.configured&&['en','ru'].includes(data.language)){configured=true;state='locked';setLanguage(data.language);return;}configured=false;state='pending';setLanguage('en');if(!data.configured&&data.canChoose===true)await choose(api);}
window.StudioI18n={get language(){return language;},get configured(){return configured;},t,initialize};captureStatic();setLanguage('en');
})();