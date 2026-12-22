# Спецификация безопасности Firestore (ТвГУ Пульс)

## Инварианты данных
1. Профиль `/users/{userId}` содержит приватные поля (`email`, `lmsCalendarUrl`, `scheduleCalendarUrl`) и доступен на чтение/запись исключительно подтверждённому владельцу (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. Задания `/users/{userId}/tasks/{taskId}` и события `/users/{userId}/events/{eventId}` требуют существования родительского профиля `/users/{userId}` с совпадающим `uid`, проверяют `ownerId == userId == request.auth.uid` и не допускают создания записей от чужого имени.
3. Все ID документов и поля ссылок проходят проверку `isValidId` (`^[a-zA-Z0-9_\-]+$`, `<= 128` символов); все строки имеют строгие лимиты длины; все URL допускают только пустую строку или `http://` / `https://`.
4. Метки времени `createdAt` и `updatedAt` принудительно сверяются с `request.time`; `createdAt`, `ownerId`, `uid` и `id` неизменяемы после создания.
5. Списки `allow list` проверяют `isOwner(userId) && resource.data.ownerId == request.auth.uid`, запрещая неавторизованное перечисление.

## Проверочные сценарии (Dirty Dozen)
1. Неавторизованное чтение `/users/u1` → PERMISSION_DENIED.
2. Чтение чужого профиля `/users/u2` пользователем `u1` → PERMISSION_DENIED.
3. Пользователь с `email_verified == false` пытается записать профиль → PERMISSION_DENIED.
4. Подмена `ownerId: "u2"` при создании задания в `/users/u1/tasks/t1` → PERMISSION_DENIED.
5. Теневое поле `isAdmin: true` при создании профиля → PERMISSION_DENIED.
6. Строка URL с `javascript:alert(1)` в поле `url` задания → PERMISSION_DENIED.
7. Слишком длинный `taskId` (> 128 символов) или спецсимволы `../evil` → PERMISSION_DENIED.
8. Подмена `createdAt` старой клиентской датой вместо `request.time` → PERMISSION_DENIED.
9. Изменение `ownerId` или `createdAt` при `update` задания → PERMISSION_DENIED.
10. Передача `notifiedStages` размером > 5 или неизвестного значения → PERMISSION_DENIED.
11. Передача строки `subject` длиной > 160 символов → PERMISSION_DENIED.
12. Список `/users/u2/tasks` от пользователя `u1` → PERMISSION_DENIED.
