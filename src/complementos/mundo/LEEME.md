# El mundo en vivo

Conecta Jarvis con [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view), un proyecto aparte de Bilawal Sidhu (código MIT; parte de sus datos no admite uso comercial). Necesita Node.js 24 y Git.

En la carpeta que contiene la de Jarvis:

```
git clone --depth 1 https://github.com/bilawalsidhu/gods-eye-view
cd gods-eye-view
npm ci --ignore-scripts
node node_modules/vite/bin/vite.js build
```

Después reinicie Jarvis. Se enciende al preguntar y se apaga tras 10 minutos sin uso, salvo que su ventana siga abierta. Solo escucha en 127.0.0.1.

No hay barcos, porque AISStream ya no da claves nuevas. Los incendios piden una clave gratuita de NASA FIRMS en `gods-eye-view/.env`.
