@echo off
cd /d "%~dp0"
title 稻妻·烟火疾行 - 账号与排行榜服务器
echo.
echo   正在启动游戏 + 账号 + 排行榜服务器（无需 Python，只需 Node.js）
echo   电脑与手机连同一个 Wi-Fi，用手机打开下面显示的地址即可
echo   注册登录后，所有设备共用同一个排行榜
echo   关闭本窗口即停止服务
echo.
node server.js
echo.
echo   若提示不是内部或外部命令，请先安装 Node.js 22 以上版本
pause