// Exact, reviewed Studio-authored API errors only; unknown messages are unchanged.
const rows = `
Требуется ключ доступа|Access key required.
Требуется отдельный ключ управления компьютером|A separate PC control key is required.
Слишком много неверных попыток. Попробуйте позже.|Too many failed attempts. Try again later.
Ожидается application/json|Expected application/json
Слишком много одновременных запросов|Too many concurrent requests
Ожидается JSON|Expected JSON
Ожидается объект JSON|Expected a JSON object
Запрос из другого источника запрещён|Requests from another origin are not permitted
Маршрут не найден|Route not found
Маршрут не найден.|Route not found.
Ошибка сервера|Server error
Доступ только с Studio|Access is restricted to Studio
Маршрут недоступен|Route unavailable
Нужен вход в Studio|Sign in to Studio first
Подождите завершения проверки|Wait for verification to finish
Введите четыре цифры|Enter four digits
Слишком много попыток. Доступ временно заблокирован|Too many attempts. Access is temporarily locked
Доступ временно заблокирован|Access is temporarily locked
Неверный PIN|Incorrect PIN
Хранилище недоступно. Проверьте Studio на ПК.|Storage unavailable. Check Studio on your PC.
Системное управление доступно только с основным ключом Studio|System control requires the primary Studio access key
Управление моделями доступно владельцу Studio.|Only the Studio owner can manage models.
Введите название устройства до 60 символов без управляющих символов.|Enter a device name of up to 60 characters without control characters.
Выберите тип устройства.|Choose a device type.
Некорректные данные устройства.|Invalid device data.
Реестр устройств недоступен. Проверьте конфигурацию на сервере.|Device registry unavailable. Check the server configuration.
Не удалось сохранить реестр устройств. Повторите попытку.|Could not save the device registry. Try again.
Доступ устройства отозван.|Device access revoked.
Для управления устройствами откройте Studio на сервере с основным ключом.|To manage devices, open Studio on the server using the primary key.
Достигнут лимит устройств. Отзовите неиспользуемый ключ.|Device limit reached. Revoke an unused key.
Устройство не найдено.|Device not found.
Недопустимое имя или формат файла|Invalid file name or format
Недопустимый путь|Invalid path
Ссылки, скрытые и системные файлы запрещены|Links, hidden files and system files are not allowed
В хранилище слишком много файлов (до 1500, до 1000 на категорию)|Too many files in storage (up to 1,500 total and 1,000 per category)
Не удалось безопасно проверить файловый каталог|Could not safely validate the file directory
Каталог обмена недоступен или является ссылкой|Exchange directory is unavailable or is a link
Каталог обмена находится за разрешёнными границами|Exchange directory is outside the permitted area
Файл не найден|File not found
Ссылки и специальные файлы запрещены|Links and special files are not permitted
Путь файла не соответствует разрешённому имени|File path does not match the permitted name
Файл изменился. Обновите список и повторите|The file has changed. Refresh the list and retry
В каталоге слишком много файлов (до 1000). Переместите лишние файлы локально|Too many files in the directory (up to 1,000). Move excess files locally
Файл с таким именем уже существует|A file with this name already exists
Каталог обмена изменился|Exchange directory has changed
Не удалось завершить сохранение файла. Проверьте каталог локально|Could not finish saving the file. Check the directory locally
Сохранённый файл изменился|The saved file has changed
Размер файла превышает 100 МБ|File size exceeds 100 MB
Не удалось записать файл|Could not write the file
Некорректный параметр|Invalid parameter
Слишком много одновременных файловых операций|Too many concurrent file operations
Неизвестный каталог|Unknown directory
Слишком много одновременных загрузок|Too many concurrent uploads
Ожидается application/octet-stream|Expected application/octet-stream
Загрузка файла прервана|File upload interrupted
Укажите файл или текстовый результат|Specify a file or text result
Укажите только один файл или текстовый результат|Specify exactly one file or text result
Укажите непустой текст ответа|Enter non-empty response text
Текстовый результат превышает 1 МБ|Text result exceeds 1 MB
Для текста используйте расширение .txt или .md|Use the .txt or .md extension for text
Некорректный идентификатор результата|Invalid result ID
Расширение файла должно совпадать с результатом|The file extension must match the result
Исходный результат изменился|The source result has changed
Некорректный идентификатор задания|Invalid job ID
Завершённый текстовый результат не найден|Completed text result not found
Некорректный этап|Invalid stage
Завершённый этап не найден|Completed stage not found
Недопустимое имя категории|Invalid category name
Недопустимая категория|Invalid category
Категория не найдена|Category not found
Категория является ссылкой или специальным файлом|Category is a link or special file
Путь категории не соответствует разрешённому имени|Category path does not match the permitted name
В хранилище слишком много категорий (до 40)|Too many categories in storage (up to 40)
Категория с таким именем уже существует|A category with this name already exists
Достигнут лимит категорий (40)|Category limit reached (40)
Хранилище изменилось. Повторите операцию|Storage has changed. Retry the operation
Хранилище изменилось. Проверьте каталог локально|Storage has changed. Check the directory locally
Хранилище недоступно|Storage unavailable
В хранилище слишком много файлов (до 1500)|Too many files in storage (up to 1,500)
Вложение изменилось или превышает допустимый размер.|Attachment changed or exceeds the size limit.
Вложение изменилось при чтении.|Attachment changed while being read.
Укажите имя новой категории|Enter a name for the new category
Достигнут лимит файлов (1500)|File limit reached (1,500)
Достигнут лимит файлов в категории (1000)|Category file limit reached (1,000)
Некорректная папка чата|Invalid chat folder
Вложение слишком велико|Attachment is too large
Загрузка прервана или файл пуст|Upload interrupted or the file is empty
Вложение изменилось или слишком велико|Attachment changed or is too large
Файл изменился|The file has changed
Файл изменился при чтении|The file changed while being read
Вложение слишком велико или пусто|Attachment is too large or empty
В папке чата уже есть другой файл с этим именем|The chat folder already contains a different file with this name
Вложение изменилось|The attachment has changed
Архив чата изменился|The chat archive has changed
Некорректный чат|Invalid chat
Некорректный проект чата|Invalid chat project
Некорректное вложение чата|Invalid chat attachment
Неизвестный формат архива чата|Unknown chat archive format
Некорректный размер вложения|Invalid attachment size
Слишком много файловых операций|Too many file operations
Слишком много загрузок|Too many uploads
Архив чата недоступен|Chat archive unavailable
Архив принадлежит другому чату|Archive belongs to a different chat
Архив изменился во время сохранения|Archive changed while being saved
Контрольная сумма вложения изменилась|Attachment checksum changed
Некорректное изображение|Invalid image
Вложение не является PNG, JPEG или WebP|Attachment is not a PNG, JPEG or WebP image
Изображения доступны только в сообщении пользователя|Images can only be attached to a user message
Выбранная модель не имеет зрения, а OCR не смог прочитать вложение. Выберите модель со зрением или другой файл.|The selected model has no vision capability, and OCR could not read the attachment. Choose a vision-capable model or another file.
Выберите до четырёх веб-источников|Choose up to four web sources
Некорректный веб-источник|Invalid web source
Веб-источник превышает допустимый размер|Web source exceeds the size limit
Некорректная ссылка источника|Invalid source link
Ссылка источника должна быть публичной HTTPS|Source link must use public HTTPS
Некорректный формат истории чатов|Invalid chat history format
История превышает допустимый размер|History exceeds the size limit
Хранилище истории недоступно|History storage unavailable
Не удалось прочитать защищённую историю. Исходные данные не изменены.|Could not read the protected history. Original data was left unchanged.
История изменилась на другом устройстве. Загрузите актуальную версию.|History changed on another device. Load the latest version.
История изменилась во время сохранения|History changed while being saved
Локальный движок не вернул поток ответа|The local engine did not return a response stream
Некорректный поток локального движка|Invalid local engine stream
Некорректный ответ локального движка|Invalid local engine response
Ответ превышает допустимую длину|Response exceeds the length limit
Поток ответа превышает допустимый размер|Response stream exceeds the size limit
Поток ответа прерван до завершения|Response stream ended prematurely
Некорректный идентификатор проекта|Invalid project ID
Недопустимый путь или защищённое имя файла|Invalid path or protected file name
Недопустимый путь папки|Invalid folder path
Папки могут иметь не более 8 уровней|Folders may be no more than eight levels deep
Недопустимый путь файла|Invalid file path
Поддерживаются текстовые файлы, исходный код, PDF, документы Office и распространённые изображения|Text files, source code, PDF, Office documents and common image formats are supported
Имя навыка должно заканчиваться на .md|A skill name must end in .md
Некорректные текстовые данные|Invalid text data
Обнаружены признаки секрета. Удалите секрет из файла перед импортом|Possible secret detected. Remove the secret from the file before importing
Текстовый файл слишком велик|Text file is too large
Требуется текст UTF-8|UTF-8 text is required
Файл больше 20 МБ|File exceeds 20 MB
Укажите имя проекта до 80 символов|Enter a project name of up to 80 characters
Имя не должно содержать секретные данные|The name must not contain secret information
Путь вне проекта|Path is outside the project
Не удалось безопасно проверить папку проекта|Could not safely validate the project folder
Каталог проекта недоступен или является ссылкой|The project directory is unavailable or is a link
Каталог изменился|Directory has changed
Слишком много объектов в проекте|Too many items in the project
Лимит проекта: 250 файлов и 50 МБ|Project limit: 250 files and 50 MB
Некорректный формат общих знаний|Invalid shared knowledge format
Некорректный формат навыка|Invalid skill format
Повтор имени навыка|Duplicate skill name
Общий объём правил и навыков превышает 64000 символов|Combined rules and skills exceed 64,000 characters
Небезопасный объект в старом реестре проектов|Unsafe item in the legacy project registry
Слишком много объектов для автоматического переноса реестра|Too many items for automatic registry migration
Найден конфликт старого и нового реестра; исходные данные сохранены|Conflict between the old and new registries; original data was preserved
Повреждённая запись старого реестра|Corrupt legacy registry record
Реестр изменился во время переноса|Registry changed during migration
Перенос реестра не подтверждён|Registry migration could not be verified
Файл был изменён другим процессом|The file was modified by another process
Не удалось подтвердить запись|Could not verify the write
Неверный формат библиотеки|Invalid library format
Не удалось прочитать общие правила|Could not read the shared rules
Общие правила повреждены|Shared rules are corrupt
Правила изменились; обновите редактор|Rules have changed; refresh the editor
Лимит сохранённых редакций правил|Saved rule revision limit reached
Некорректные правила|Invalid rules
Некорректный формат навыков проекта|Invalid project skills format
Папка .studio-skills не принадлежит этому проекту|The .studio-skills folder does not belong to this project
Папка .studio-skills принадлежит другому проекту|The .studio-skills folder belongs to a different project
Папка .studio-skills уже содержит сторонние файлы|The .studio-skills folder already contains unrelated files
Не удалось прочитать навыки проекта|Could not read project skills
Библиотека навыков проекта повреждена|Project skills library is corrupt
Навыки проекта изменились; загрузите актуальную версию|Project skills have changed; load the latest version
Лимит сохранённых редакций навыков проекта|Saved project skill revision limit reached
Папка находится вне области проектов|Folder is outside the project area
Раздел должен быть текстом|The section must be text
Метаданные проекта повреждены|Project metadata is corrupt
Проект не найден|Project not found
Проект в корзине. Восстановите его для работы с файлами|The project is in the trash. Restore it to work with its files
Достигнут лимит проектов|Project limit reached
Каталог проекта недоступен|Project directory unavailable
Слишком много объектов в рабочей папке|Too many items in the working folder
Лимит 64 проекта, включая корзину|Limit of 64 projects, including the trash
Папка с таким именем уже существует. Выберите её при привязке|A folder with this name already exists. Select it when linking a project
Папка с таким именем уже существует|A folder with this name already exists
Выберите существующую папку|Select an existing folder
Папка не найдена в разрешённой области|Folder not found within the permitted area
Эта папка уже связана с проектом|This folder is already linked to a project
Требуется актуальная редакция проекта|The current project revision is required
Проект изменился. Обновите список проектов|Project has changed. Refresh the project list
Сначала восстановите проект из корзины|Restore the project from the trash first
Проект уже активен|Project is already active
Лимит редакций проекта|Project revision limit reached
Некорректный статус закрепления|Invalid pinned status
Метаданные проекта слишком велики|Project metadata is too large
Лимит резервных редакций проекта|Project backup revision limit reached
Метаданные проекта изменились во время сохранения|Project metadata changed while being saved
Не удалось подтвердить сохранение метаданных|Could not verify the metadata write
В проекте уже есть папка Project или Data. Существующие файлы не изменены.|Project or Data folder already exists in the project. Existing files were not changed.
Ссылки и специальные файлы не переносятся|Links and special files are not migrated
Конфликт путей при переносе проекта|Path conflict during project migration
Файл проекта изменился|Project file changed
Не удалось подтвердить перенос файла проекта|Could not verify the migrated project file
Этот файл можно скачать, но он не является редактируемым текстом|This file can be downloaded but is not editable text
Недопустимый путь вложения|Invalid attachment path
Вложение проекта изменилось|Project attachment changed
Недопустимое медиавложение проекта|Invalid project media attachment
Папка или файл с таким именем уже существует|A folder or file with this name already exists
Лимит 100 резервных копий. Разберите локальные архивы перед следующим изменением|Limit of 100 backups. Organize the local archives before the next change
Некорректный запрос изменения файла|Invalid file edit request
Редактирование возможно только для текстовых файлов|Only text files can be edited
Файл уже существует. Сначала откройте его|File already exists. Open it first
Для изменения существующего файла требуется его актуальная версия SHA-256|Editing an existing file requires its current SHA-256 version
Файл изменился. Откройте актуальную версию перед сохранением|File has changed. Open the latest version before saving
Лимит проекта: 50 МБ|Project limit: 50 MB
Файл изменился во время сохранения|File changed while being saved
Сначала выберите проект|Choose a project first
До 20 выбранных файлов|Up to 20 selected files
Для одного запроса выберите до шести текстовых файлов; остальные можно анализировать отдельным сообщением|Select up to six text files per request; the rest can be analyzed in a separate message
Бинарные файлы доступны для переноса, не для текстового контекста|Binary files are available for transfer, not as text context
Один из выбранных файлов недоступен|One of the selected files is unavailable
Слишком много операций с проектами|Too many project operations
Маршрут проекта не найден|Project route not found
Укажите имя модели Ollama.|Enter the Ollama model name.
Укажите локальную модель Ollama, например llama3.2:1b.|Enter a local Ollama model, for example llama3.2:1b.
Укажите имя файла SD 1.5 в формате .safetensors, без пути.|Enter an SD 1.5 .safetensors file name, without the path.
Некорректное название или описание.|Invalid name or description.
Ожидаются параметры модели.|Model parameters are required.
Поддерживаются Ollama и изображения SD 1.5.|Ollama and SD 1.5 image models are supported.
Подтвердите совместимость checkpoint с Stable Diffusion 1.5.|Confirm that the checkpoint is compatible with Stable Diffusion 1.5.
Укажите безопасный минимум свободной ОЗУ: от 2 до 512 ГиБ.|Set a safe minimum of 2 to 512 GiB of free RAM.
Каталог локальных настроек недоступен.|Local settings directory unavailable.
Файл локальных моделей недоступен.|Local model file unavailable.
Некорректный файл локальных моделей.|Invalid local model file.
Эта модель уже входит в основной каталог.|This model is already in the main catalog.
Модель не найдена в локальном хранилище Ollama. Сначала установите её.|Model not found in local Ollama storage. Install it first.
Checkpoint не найден в папке checkpoints.|Checkpoint not found in the checkpoints folder.
Лимит пользовательских моделей достигнут.|Custom model limit reached.
На диске осталось менее 2 ГиБ. Загрузка остановлена.|Less than 2 GiB of disk space remains. Download stopped.
Ollama не смог загрузить модель. Проверьте имя модели, сеть и свободное место.|Ollama could not download the model. Check its name, network and free disk space.
Модель превышает лимит загрузки 50 ГиБ.|The model exceeds the 50 GiB download limit.
Некорректный ответ Ollama.|Invalid Ollama response.
Ollama не подтвердил завершение загрузки.|Ollama did not confirm the completed download.
Загрузка остановлена.|Download stopped.
Не удалось завершить загрузку модели.|Could not complete the model download.
Подтвердите сетевую загрузку весов.|Confirm downloading the model weights over the network.
Дождитесь завершения активных задач.|Wait for active jobs to finish.
Неизвестная модель|Unknown model
Модель ещё не установлена|Model is not installed yet
Укажите сообщения|Specify messages
Некорректное сообщение|Invalid message
Модель израсходовала доступный бюджет на рассуждение и не вернула итог. Отключите глубокое рассуждение либо сократите запрос.|The model used its available reasoning budget without producing a final answer. Disable deep reasoning or shorten the request.
Модель вернула пустой ответ. Повторите запрос или выберите другую модель.|The model returned an empty response. Retry the request or choose another model.
Модель не вернула полный JSON-дизайн. Попробуйте другую модель.|The model did not return a complete JSON design. Try another model.
Напишите описание (до 8000 символов)|Enter a description (up to 8,000 characters)
Локальный переводчик Qwen 0.8B не установлен. Напишите описание по-английски.|The local Qwen 0.8B translator is not installed. Write the description in English.
Выберите модель изображений|Select an image model
Сила редактирования должна быть от 0,1 до 0,95|Edit strength must be between 0.1 and 0.95
Модель AnimateDiff ещё не установлена|AnimateDiff model is not installed yet
Модуль AnimateDiff ещё не подключён|AnimateDiff module is not connected yet
ComfyUI не принял задачу|ComfyUI did not accept the job
ComfyUI сообщил об ошибке генерации|ComfyUI reported a generation error
Не удалось получить изображение|Could not retrieve the image
Истекло время генерации|Generation timed out
FFmpeg ещё не установлен|FFmpeg is not installed yet
FFprobe ещё не установлен|FFprobe is not installed yet
Не удалось определить параметры видео.|Could not determine video parameters.
RIFE ещё не установлен|RIFE is not installed yet
Real-ESRGAN ещё не установлен|Real-ESRGAN is not installed yet
Неподдерживаемый тип или размер файла|Unsupported file type or size
Аудиодвижок ещё не установлен|Audio engine is not installed yet
Выберите автоопределение языка, русский или английский.|Choose automatic language detection, Russian or English.
Выберите обычный или быстрый голос.|Choose a standard or fast voice.
Некорректный режим сравнения голосов.|Invalid voice comparison mode.
Голос Windows для выбранного языка недоступен. Установите локальный голос в параметрах речи или выберите обычный режим.|Windows voice for the selected language is unavailable. Install a local voice in speech settings or choose standard mode.
Не удалось озвучить текст локальным голосом Windows.|Could not read the text using the local Windows voice.
Пакет выбранного голоса отсутствует или повреждён.|The selected voice package is missing or corrupt.
Используйте не более 24 фрагментов с разными голосами.|Use no more than 24 fragments with different voices.
Неизвестный голос. Выберите доступный голос из списка маркеров.|Unknown voice. Select an available voice from the marker list.
После указания голоса введите текст для озвучивания.|Enter text for speech after specifying the voice.
Язык текста не соответствует выбранному голосу. Выберите подходящий голос или автоопределение.|Text language does not match the selected voice. Choose a matching voice or automatic detection.
Для этого алфавита нет подходящего локального голоса.|No suitable local voice is available for this writing system.
Текст не соответствует выбранному языку озвучки. Выберите автоопределение или подходящий голос.|Text does not match the selected speech language. Choose automatic detection or a matching voice.
Выберите установленную модель с поддержкой инструментов|Choose an installed model that supports tools
Модель смыслового поиска ещё не установлена|Semantic search model is not installed yet
Движок OCR ещё не проверен и не готов|OCR engine has not been validated and is not ready
Движок OCR вернул некорректный результат|OCR engine returned an invalid result
Движок OCR не вернул текст|OCR engine did not return text
Движок OCR не готов|OCR engine is not ready
Некорректный результат OCR|Invalid OCR result
Неизвестный специализированный инструмент.|Unknown specialized tool.
Исполнитель не вернул ожидаемый файл.|The worker did not return the expected file.
Исполнитель вернул недоступный или пустой файл.|The worker returned an unavailable or empty file.
Точный калькулятор не должен запускать модель|The exact calculator must not launch a model
Не удалось восстановить локальный текстовый движок между этапами.|Could not restore the local text engine between stages.
Не удалось прочитать изображение. Выберите более чёткий файл.|Could not read the image. Choose a clearer file.
Модель планировщика недоступна|Planner model unavailable
Этап недоступен в этом режиме|Stage unavailable in this mode
Выбранная модель этапа недоступна|Selected stage model unavailable
Этот инструмент ещё не настроен|This tool is not configured yet
Некорректный безопасный режим|Invalid safety mode
Архив истории недоступен. Повторный запуск не выполнен, чтобы избежать дубликата.|History archive unavailable. The job was not restarted to avoid a duplicate.
Очередь заполнена|Queue is full
Подтвердите завершение выбранного процесса|Confirm terminating the selected process
Процесс уже изменился. Обновите список.|The process has changed. Refresh the list.
Этот процесс защищён или принадлежит другому пользователю.|This process is protected or belongs to another user.
Не удалось завершить процесс. Возможно, он уже закрыт или защищён Windows.|Could not terminate the process. It may have already closed or be protected by Windows.
Руководство недоступно|Guide unavailable
Укажите проект|Specify a project
Проводник доступен только на Windows|File Explorer is available only on Windows
Проводник Windows не найден|Windows File Explorer not found
Не удалось запустить проводник|Could not start File Explorer
Контекст проекта доступен для текстовых моделей и кода|Project context is available for text and code models
Выберите от 1 до 100 записей истории.|Select 1 to 100 history entries.
Выберите Studio для удаления созданных файлов.|Select Studio to delete generated files.
Активные задачи нельзя удалять. Дождитесь завершения.|Active jobs cannot be deleted. Wait for them to finish.
Запись не относится к выбранному инструменту.|Entry does not belong to the selected tool.
Этот результат используется в чате. Можно удалить запись истории, не удаляя общий файл.|This result is used in a chat. You can remove the history entry without deleting the shared file.
Папка результатов недоступна.|Results folder unavailable.
Файл не является обычным результатом Studio.|File is not a regular Studio output.
Защищённый архив истории временно недоступен. Запись не удалена.|Protected history archive is temporarily unavailable. The entry was not deleted.
Задача не найдена|Job not found
Эта задача уже завершена|This job has already finished
Не удалось открыть файл|Could not open the file
Задача отменена|Job cancelled
Укажите режим, приоритет и задачу до 4000 символов|Specify a mode, priority and task of up to 4,000 characters
Некорректный режим выполнения|Invalid execution mode
Изображение до 5 МБ и текст до 2500 символов|Image up to 5 MB and text up to 2,500 characters
Операцию с исходным файлом выполните отдельной задачей; затем запросите анализ результата.|Process the source file as a separate job, then request analysis of the result.
Выберите модель и задание до 4000 символов|Choose a model and a task of up to 4,000 characters
Некорректное разрешение веб-доступа|Invalid web access permission
Модель недоступна или не поддерживает инструменты|Model is unavailable or does not support tools
Укажите проект и поисковый запрос до 1000 символов|Specify a project and search query of up to 1,000 characters
Безопасный режим: измените описание, исключив откровенные, жестокие или пугающие сцены.|Safety mode: revise the description to exclude explicit, violent or frightening scenes.
Безопасный режим: запрос содержит откровенное или пугающее содержание. Переформулируйте его нейтрально.|Safety mode: the request contains explicit or frightening content. Rephrase it neutrally.
Не удалось определить частоту кадров видео.|Could not determine the video frame rate.
Этот локальный режим повышает частоту до 24 FPS. Видео уже имеет 24 FPS или больше.|This local mode increases the frame rate to 24 FPS. The video already has 24 FPS or more.
Видео содержит слишком мало кадров.|The video contains too few frames.
Выберите поддерживаемый размер 384, 512 или 768 px (до 512×768).|Choose a supported size of 384, 512 or 768 px (up to 512×768).
Seed должен быть целым числом от 0 до 2147483647 или оставьте поле пустым.|Seed must be an integer from 0 to 2,147,483,647, or leave the field blank.
Отрицательное описание должно содержать не более 2000 символов.|Negative prompt must contain no more than 2,000 characters.
Windows заблокировала библиотеку медиадвижка политикой целостности (4551). Защита не изменена; для работы требуется доверенная совместимая сборка.|Windows blocked a media engine library under its integrity policy (4551). Protection was not changed; a trusted compatible build is required.
ComfyUI не запустился. Проверьте журнал медиадвижка.|ComfyUI failed to start. Check the media engine log.
ComfyUI: холодный запуск занял более пяти минут. Движок остановлен; повторите запрос после освобождения ресурсов.|ComfyUI: cold start took over five minutes. The engine was stopped; retry after freeing resources.
Локальный переводчик не вернул корректный английский текст. Попробуйте сократить описание или написать его по-английски.|The local translator did not return valid English text. Try shortening the description or writing it in English.
Qwen-Image 2.1 Turbo пока доступна только для генерации изображений по тексту.|Qwen-Image 2.1 Turbo is currently available only for text-to-image generation.
Некорректный фильтр истории|Invalid history filter
Некорректный идентификатор запроса|Invalid request ID
Неизвестный раздел истории|Unknown history section
Размер страницы должен быть от 1 до 99|Page size must be from 1 to 99
Некорректная страница истории|Invalid history page
Защищённый архив истории временно недоступен. Записи не удалены.|Protected history archive is temporarily unavailable. Entries were not deleted.
Агент принимает от 1 до 12 текстовых сообщений|The agent accepts 1 to 12 text messages
Агент принимает только текстовые сообщения|The agent accepts only text messages
Контекст диалога агента ограничен 4000 символами|Agent conversation context is limited to 4,000 characters
Укажите запрос агента|Specify the agent request
Введите текстовый запрос агента (до 4000 символов)|Enter the agent's text request (up to 4,000 characters)
Для веб-запроса отдельно разрешите публичный поиск|Allow public search separately for the web request
Укажите публичный запрос без пробелов по краям|Enter a public query without leading or trailing spaces
Укажите отдельный публичный поисковый запрос или HTTPS-ссылку|Specify a separate public search query or HTTPS link
Выберите установленную локальную текстовую модель|Choose an installed local text model
Модель не подтверждает поддержку инструментов Ollama|The model does not confirm support for Ollama tools
Локальный агент недоступен|Local agent unavailable
Публичные веб-инструменты недоступны|Public web tools unavailable
Задача агента не создана|Agent job was not created
Нет доступного текста|No text available
Локальная модель не вернула ответ|The local model returned no response
Локальная модель не сформировала текстовый ответ|The local model did not produce a text response
Превышено время выполнения агента|Agent execution timed out
Неизвестный тип задачи|Unknown task type
Недостаточно свободной оперативной памяти даже для самой лёгкой доступной модели. Освободите ОЗУ.|Not enough free RAM even for the lightest available model. Free some RAM.
Подходящая модель ещё недоступна|A suitable model is not available yet
Для видео недоступна базовая модель изображения.|The base image model required for video is unavailable.
Для этой операции нужен исходный файл|This operation requires a source file
Некорректный результат локальной модели поиска|Invalid local search model result
Модель не вернула ожидаемые векторы поиска|The model did not return the expected search vectors
Локальная проверка орфографии недоступна|Local spellcheck unavailable
Проверка орфографии занята|Spellcheck is busy
Проверка орфографии: до 6000 символов|Spellcheck: up to 6,000 characters
Слишком сложная формула|Formula is too complex
Ожидается группа|Expected a group
Незакрытая группа|Unclosed group
Неподдерживаемая команда|Unsupported command
Недопустимая формула|Invalid formula
Неизвестный параметр|Unknown parameter
Формула слишком длинная|Formula is too long
Нет проверенного checkpoint для видео.|No verified checkpoint for video.
Для такой комбинации требуется больше трёх этапов. Разделите задачу.|This combination requires more than three stages. Split the task.
Исполнитель не вернул ожидаемый результат.|The worker did not return the expected result.
Не получен текст для озвучивания. Укажите его явно или подготовьте текст отдельным этапом.|No text was received for speech. Specify it directly or prepare the text in a separate stage.
Некорректный режим аналитики или приоритет.|Invalid analysis mode or priority.
Задача должна содержать от 1 до 4000 символов.|A task must contain 1 to 4,000 characters.
Некорректный проект.|Invalid project.
Некорректный выбор файлов.|Invalid file selection.
Аналитика недоступна.|Analysis unavailable.
Для быстрой озвучки укажите сам текст после двоеточия или в кавычках; для создания текста и озвучки выберите глубокий режим.|For quick speech, enter the actual text after a colon or in quotation marks; to generate text and speech, choose deep mode.
Для нескольких типов результатов выберите глубокий режим.|Choose deep mode for multiple result types.
Изображение слишком велико. До 1024×1024, не более 120 кадров и 48 млн пикселей всех кадров.|Image is too large. Up to 1024×1024, 120 frames and 48 million pixels across all frames.
Повреждён PNG|Corrupted PNG
Повреждена анимация PNG|Corrupted PNG animation
Повреждён кадр PNG|Corrupted PNG frame
Слишком много кадров PNG|Too many PNG frames
Повреждён GIF|Corrupted GIF
Повреждён кадр GIF|Corrupted GIF frame
Повреждён JPEG|Corrupted JPEG
Повреждён WebP|Corrupted WebP
Повреждена анимация WebP|Corrupted WebP animation
Повреждён кадр WebP|Corrupted WebP frame
Загрузите PNG, JPEG, GIF или WebP до 2 МБ.|Upload PNG, JPEG, GIF or WebP up to 2 MB.
Файл недопустим или слишком велик.|The file is invalid or too large.
Поддерживаются только PNG, JPEG, GIF и WebP. SVG и ссылки не принимаются.|Only PNG, JPEG, GIF and WebP are supported. SVG and links are not accepted.
Имя от 1 до 40 символов.|Name must be 1 to 40 characters.
Некорректные данные персонажа|Invalid character data
Не удалось прочитать защищённое хранилище персонажей. Исходные данные не изменены.|Could not read the protected character storage. Original data was left unchanged.
Хранилище персонажей заполнено.|Character storage is full.
Персонажи изменились на другом устройстве. Обновите список и повторите.|Characters changed on another device. Refresh the list and retry.
Персонаж не найден.|Character not found.
Можно создать не более 8 персонажей.|You can create up to eight characters.
Подтвердите удаление AI-дизайна.|Confirm removal of the AI design.
Подтвердите удаление персонажа.|Confirm deleting the character.
Оставьте хотя бы одного персонажа.|Keep at least one character.
Общий предел загруженных изображений — 20 МБ.|Total uploaded image limit is 20 MB.
Изображение не найдено.|Image not found.
Маршрут персонажей не найден.|Character route not found.
Хранилище персонажей временно недоступно.|Character storage is temporarily unavailable.
Недопустимая форма.|Invalid shape.
Модель должна вернуть ровно 16 строк по 16 пикселей.|The model must return exactly 16 rows of 16 pixels.
Модель вернула почти пустой силуэт. Повторите с другой моделью.|The model returned an almost empty silhouette. Retry with another model.
Свободная форма слишком заполнена. Выберите более сильную модель или готовый контур.|The freeform shape is too filled in. Choose a stronger model or a preset outline.
Силуэт слишком тонкий для отображения.|Silhouette is too thin to display.
Нужны все шесть реакций персонажа.|All six character reactions are required.
Некорректный дизайн персонажа.|Invalid character design.
Выберите два допустимых цвета и стиль.|Choose two valid colors and a style.
Не указан источник дизайна.|No design source specified.
Каталог вернул неподдерживаемый формат.|Catalog returned an unsupported format.
Некорректный запрос.|Invalid request.
Подтвердите передачу текста выбранному провайдеру.|Confirm sending the text to the selected provider.
Некорректный идентификатор модели.|Invalid model ID.
Разрешены только бесплатные модели OpenRouter и openrouter/free.|Only free OpenRouter models and openrouter/free are allowed.
Подтвердите возможное списание средств для этого запроса.|Confirm possible charges for this request.
Укажите точный ID Gemini.|Specify the exact Gemini ID.
Укажите от 1 до 15 сообщений.|Specify 1 to 15 messages.
Сообщение должно содержать только текст.|Message must contain text only.
Последнее сообщение должно быть запросом; общий предел — 90 000 символов.|The last message must be a request; the total limit is 90,000 characters.
Предел ответа: 128–4096 токенов.|Response limit: 128–4,096 tokens.
Ответ провайдера слишком большой.|Provider response is too large.
Ключ или доступ к модели отклонён. Проверьте аккаунт и квоту у провайдера.|Key or model access was rejected. Check your account and quota with the provider.
Провайдер запросил оплату. Studio не переключился на платную модель.|The provider requested payment. Studio did not switch to a paid model.
Модель не найдена или больше недоступна.|Model not found or no longer available.
Лимит запросов или загрузка провайдера. Попробуйте позже; автоматического повтора нет.|Request limit or provider load reached. Try later; there is no automatic retry.
Провайдер отклонил запрос. Проверьте доступность и выбранную модель.|Provider rejected the request. Check availability and the selected model.
Подключите API-ключ в этом сеансе.|Connect the API key in this session.
Сеанс ключа истёк. Подключите ключ снова.|Key session expired. Connect the key again.
Не удалось обновить публичный каталог OpenRouter. Проверьте сеть.|Could not refresh the public OpenRouter catalog. Check the network.
Дождитесь окончания предыдущего онлайн-запроса.|Wait for the previous online request to finish.
Подождите немного перед новым запросом.|Wait a moment before making a new request.
Провайдер сообщил ненулевую стоимость вопреки ограничению. Сеанс отключён; проверьте биллинг.|Provider reported a nonzero cost despite the restriction. The session was disconnected; check billing.
Провайдер не вернул текстовый ответ. Повторите вручную или смените модель.|Provider did not return a text response. Retry manually or change models.
Онлайн-провайдер не ответил или превысил время ожидания. Повтор не выполнялся.|The online provider did not respond or timed out. No retry was performed.
Укажите пустой объект.|Provide an empty object.
Введите действительный API-ключ выбранного провайдера.|Enter a valid API key for the selected provider.
Слишком много подключённых сеансов. Отключите старые ключи либо дождитесь истечения срока.|Too many connected sessions. Disconnect old keys or wait for them to expire.
Поток ответа прервался. Повтор не выполнялся.|Response stream was interrupted. No retry was performed.
Онлайн-маршрут не найден.|Online route not found.
Ошибка онлайн-сервиса.|Online service error.
Провайдер не вернул поток ответа.|Provider did not return a response stream.
Провайдер изменил уже полученный текст.|Provider changed text that had already been received.
Некорректный поток ответа провайдера.|Invalid provider response stream.
Провайдер прервал генерацию. Повтор не выполнялся.|Provider interrupted generation. No retry was performed.
Ответ провайдера превышает допустимую длину.|Provider response exceeds the length limit.
Поток ответа прерван до завершения. Повтор не выполнялся.|Response stream ended prematurely. No retry was performed.
Провайдер не вернул текстовый ответ.|Provider did not return a text response.
Некорректный адрес. Нужна публичная HTTPS-ссылка|Invalid address. A public HTTPS link is required
Некорректный HTTPS-адрес|Invalid HTTPS address
Разрешены только публичные HTTPS-страницы без логина и нестандартного порта|Only public HTTPS pages without credentials or nonstandard ports are allowed
Локальные, служебные адреса и IP-адреса запрещены|Local, service and literal IP addresses are prohibited
Ссылка содержит параметры доступа или секретные данные|Link contains access parameters or secret data
Ссылка содержит похожие на секрет данные|Link contains data resembling a secret
Введите короткий публичный запрос без личных данных и ключей|Enter a short public query without personal data or keys
Поисковый запрос должен содержать от 2 до 180 символов|Search query must contain 2 to 180 characters
Публичный ресурс не ответил вовремя|Public resource did not respond in time
Не удалось определить публичный адрес ресурса|Could not determine the public address of the resource
У ресурса нет доступного публичного адреса|The resource has no accessible public address
Ресурс указывает на локальный или служебный адрес|Resource points to a local or service address
Ресурс не предоставил поддерживаемый текстовый формат|Resource did not provide a supported text format
Публичный сервис ограничил запросы. Попробуйте позже|The public service rate-limited requests. Try again later
Публичная страница не найдена|Public page not found
Публичный ресурс не разрешил чтение без авторизации|Public resource did not allow reading without authorization
Публичный ресурс вернул ошибку|Public resource returned an error
Соединение с публичным ресурсом прервано|Connection to public resource interrupted
Публичный ресурс прервал передачу|Public resource interrupted the transfer
Сжатый ответ ресурса не поддерживается|Compressed resource response is not supported
Ответ поиска слишком большой|Search response is too large
Подключение не совпало с проверенным публичным адресом|Connection did not match the verified public address
Не удалось подключиться к публичному HTTPS-ресурсу|Could not connect to the public HTTPS resource
Недопустимый формат запроса|Invalid request format
Перенаправление за пределы поискового сервиса запрещено|Redirects outside the search service are prohibited
Публичный ресурс зациклил перенаправления|Public resource entered a redirect loop
Слишком много перенаправлений|Too many redirects
Некорректное перенаправление публичного ресурса|Invalid public resource redirect
Ответ публичного ресурса слишком большой|Public resource response is too large
Публичный ресурс недоступен|Public resource unavailable
Wikipedia не предоставила результат поиска|Wikipedia did not provide a search result
GitHub не предоставил результат поиска|GitHub did not provide a search result
Неизвестный источник поиска|Unknown search source
Поисковый сервис вернул неверный формат данных|Search service returned an invalid data format
На публичной странице не найден читаемый текст. Возможно, ресурс требует JavaScript|No readable text was found on the public page. The resource may require JavaScript
Слишком много одновременных веб-запросов|Too many concurrent web requests
Слишком много веб-запросов. Попробуйте позже|Too many web requests. Try again later
Запрос веб-инструмента слишком большой|Web tool request is too large
Переданы лишние параметры веб-инструмента|Unexpected web tool parameters were supplied
Используйте стандартное название категории выбранного языка.|Use the standard category name for the selected language.
Содержимое файла не соответствует разрешённому формату|File content does not match the permitted format
`;
const en = new Map(rows.trim().split('\n').map(line=>line.split('|')));
const ru = new Map([
  ['Studio language settings are unavailable. Existing settings have not been changed.', 'Настройки языка Studio недоступны. Существующие настройки не изменены.'],
  ['Choose English or Russian.', 'Выберите английский или русский язык.'],
  ['Studio language has already been selected.', 'Язык Studio уже выбран.'],
]);
export const studioErrorMessageCount = en.size + ru.size;
export function translateStudioError(message, language) {
  if (typeof message !== 'string') return message;
  if (language === 'en') return en.get(message) ?? message;
  if (language === 'ru') return ru.get(message) ?? message;
  return message;
}
