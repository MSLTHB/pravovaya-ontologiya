@echo off
chcp 65001 >nul
rem Запуск Яндекс.Браузера с отладочным портом для сбора выдачи и Wordstat.
rem Двойной клик по этому файлу. Окно браузера останется открытым — это normalный режим:
rem в нём можно один раз войти в Яндекс, чтобы заработал Wordstat.
rem Порт 9333 слушает только локально (127.0.0.1).

set BROWSER="C:\Program Files\Yandex\YandexBrowser\Application\browser.exe"
if not exist %BROWSER% set BROWSER="C:\Program Files (x86)\Yandex\YandexBrowser\Application\browser.exe"

set PROFILE=%~dp0..\..\.browser-profile
if not exist "%PROFILE%" mkdir "%PROFILE%"

echo Запускаю Яндекс.Браузер с отладочным портом 9333...
echo Профиль: %PROFILE%
start "" %BROWSER% --remote-debugging-port=9333 --user-data-dir="%PROFILE%" --no-first-run --no-default-browser-check --disable-features=Translate https://wordstat.yandex.ru/
echo.
echo Если браузер открылся — можно закрывать это окно.
echo Войдите в Яндекс в открывшемся окне, иначе Wordstat не отдаст данные.
timeout /t 5 >nul
