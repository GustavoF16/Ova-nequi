\# 14 - Android Platform



\# Plataforma Android



\## Introducción



OVA Nequi puede ejecutarse como aplicación Android mediante Capacitor.



La plataforma Android reutiliza la aplicación Angular/Ionic y la empaqueta dentro de un WebView nativo administrado por Capacitor.



\---



\# Arquitectura Android



\## Arquitectura General



```text

Usuario

&#x20;   │

&#x20;   ▼

Android

&#x20;   │

&#x20;   ▼

Capacitor

&#x20;   │

&#x20;   ▼

WebView

&#x20;   │

&#x20;   ▼

Angular + Ionic

```



\---



\# Tecnologías Android



\## Plataforma



```text

Android

```



\---



\## Framework Móvil



```text

Capacitor 9

```



\---



\## Lenguaje Nativo



```text

Java

```



\---



\## MainActivity



Archivo:



```text

android/app/src/main/java/io/ionic/starter/MainActivity.java

```



Código:



```java

public class MainActivity extends BridgeActivity {}

```



\---



\# Capacitor



\## Archivo



```text

capacitor.config.ts

```



\---



\## Configuración Actual



```typescript

appId: 'io.github.gustavof16.ovanequi'

appName: 'ova-nequi'

webDir: 'www'

```



\---



\# Observación Técnica



Actualmente el proyecto mantiene:



```text

io.github.gustavof16.ovanequi

```



como identificador heredado del template inicial.



\---



\## Recomendación Futura



Cambiar a:



```text

co.edu.poligran.ovanequi

```



o



```text

com.gustavoforero.ovanequi

```



según la estrategia de publicación.



\---



\# AndroidManifest



Archivo:



```text

AndroidManifest.xml

```



\---



\## Permisos



Actualmente:



```xml

android.permission.INTERNET

```



\---



\## Función



Permitir:



\- APIs remotas.

\- Sincronización.

\- Descarga de recursos.



\---



\# File Provider



Configurado:



```xml

androidx.core.content.FileProvider

```



\---



\## Función



Permitir:



```text

Exportación PDF

Almacenamiento de archivos

```



\---



\# Certificados PDF



El certificado se genera con jsPDF. En Android, el plugin nativo
`CertificateDocumentPlugin` abre el selector del sistema
(`ACTION_CREATE_DOCUMENT`) y escribe el PDF en la ubicación elegida. Cancelar
el selector no guarda el archivo. La descarga también funciona sin conexión.

Al actualizar una instalación existente, el WebView puede conservar
temporalmente la versión anterior del contenido web; cierra completamente y
vuelve a abrir la aplicación si todavía muestra el comportamiento anterior.



\---



\# Configuración SDK



Archivo:



```text

android/variables.gradle

```



\---



\## Versiones



\### minSdkVersion



```text

26

```



Android 8.0



\---



\### targetSdkVersion



```text

37

```



Android 17 (API 37)



\---



\### compileSdkVersion



```text

37

```



\---



\# Compatibilidad Android



La aplicación soporta:



```text

Android 7+

```



\---



\# Dependencias Android



\## AndroidX



Configurado:



```properties

android.useAndroidX=true

```



\---



\## Librerías



\### AppCompat



```text

1.7.1

```



\---



\### Activity



```text

1.11.0

```



\---



\### Fragment



```text

1.8.9

```



\---



\### Core



```text

1.17.0

```



\---



\# SQLite



\## Plugin



```text

@capacitor-community/sqlite

```



\---



\## Función



Persistencia local Android.



\---



\# Packaging Options



Archivo:



```text

build.gradle

```



Incluye exclusiones para:



```text

META-INF/LICENSE

META-INF/NOTICE

```



\---



\## Objetivo



Evitar conflictos de:



```text

Duplicate Classes

```



relacionados con SQLite.



\---



\# Splash Screen



Ubicación:



```text

android/app/src/main/res/drawable\*

```



\---



\## Recursos



```text

splash.png

```



\---



\## Resoluciones



```text

Portrait

Landscape

Múltiples tamaños Android

```



\---



\# Recursos Android



\## Strings



Archivo:



```text

strings.xml

```



\---



\## Nombre Aplicación



```text

ova-nequi

```



\---



\## Actividad Principal



```text

ova-nequi

```



\---



\## Package Name



Actual:



```text

io.github.gustavof16.ovanequi

```



\---



\# Build Android



\## Compilar Angular



```bash

npx ng build --configuration production

```



\---



\## Copiar Assets



```bash

npx cap copy android

```



\---



\## Sincronizar Plugins



```bash

npx cap sync

```



\---



\## Abrir Android Studio



```bash

npx cap open android

```



\---



\# Testing Android



Infraestructura disponible:



\## JUnit



```text

4.13.2

```



\---



\## Espresso



```text

3.7.0

```



\---



\## Android JUnit



```text

1.3.0

```



\---



\# Pruebas Existentes



Generadas automáticamente:



```text

ExampleInstrumentedTest.java

ExampleUnitTest.java

```



\---



\# Secure Storage

> **Estado actualizado:** el plugin nativo ya está instalado y sincronizado.
> Las notas que indiquen “preparado” o “no operativo” corresponden a una
> situación anterior y quedan reemplazadas por
> [`26-current-state-baseline.md`](./26-current-state-baseline.md).



\## Estado

Operativo mediante `@aparajita/capacitor-secure-storage` 8.0.1.
La APK debug fue compilada correctamente después de `npx cap sync android`.



\---



\# Offline First en Android



La aplicación puede continuar operando debido a:



```text

SQLite

LocalStorage fallback

Pending Sync Queue

```



\---



\# Integraciones Capacitor



Actualmente instaladas:



```text

@capacitor/app

@capacitor/filesystem

@capacitor/status-bar

@capacitor/haptics

@capacitor/keyboard

@capacitor/android

```



\---



\# Estado Actual



\## Implementado



✅ Android nativo.



✅ SQLite.



✅ Certificados PDF.



✅ Persistencia local.



✅ Offline First.



✅ Capacitor.



\---



\## Pendiente



⚠️ Publicación Play Store.

⚠️ Package Name definitivo.

⚠️ Autenticación y autorización remotas.



\---



\# Conclusión



La plataforma Android de OVA Nequi se encuentra correctamente configurada y preparada para ejecución en dispositivos Android modernos.



La solución aprovecha Capacitor para reutilizar el frontend Angular/Ionic y complementarlo con capacidades nativas como almacenamiento SQLite y generación de archivos PDF.



La arquitectura actual proporciona una base sólida para futuras mejoras orientadas a seguridad móvil, sincronización remota y publicación oficial.

## APK debug con firma estable en GitHub Actions

El workflow `Android APK` compila en cada push a `Integration`, `Laboratory` y
`main`, o mediante ejecución manual. Publica el APK como artefacto durante
30 días. Tras generar, verificar y publicar una APK nueva, el workflow elimina
los artefactos APK anteriores de esa misma rama; los de las demás ramas no se
modifican. Si falla la compilación, se conserva la APK anterior. Si falla la
limpieza, la ejecución informa el error y puede quedar más de una APK.
Una ejecución manual de una revisión más antigua no elimina APK de ejecuciones
más recientes. El historial de ejecuciones es independiente de los artefactos.

El propietario debe configurar
el secreto de repositorio `ANDROID_DEBUG_KEYSTORE_BASE64`; si falta o es
inválido, el workflow falla explícitamente y no genera una firma nueva.
La compilación usa explícitamente el keystore restaurado y comprueba la firma
del APK contra su certificado antes de publicar el artefacto.

El secreto contiene, en Base64, un keystore Android **debug** con alias
`androiddebugkey` y contraseñas de almacén y clave `android`. No se debe subir
el keystore, el Base64 ni contraseñas al repositorio, ni compartirlos en chats.
La clave debug es solo para pruebas: no sirve como firma de producción.

En PowerShell, el propietario puede reutilizar su keystore debug local
`$env:USERPROFILE\.android\debug.keystore`, si es el que firmó el APK instalado.
Si no existe o se prefiere una clave dedicada nueva, puede crear una fuera del
repositorio con JDK 21:

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.android" | Out-Null
keytool -genkeypair -v -keystore "$env:USERPROFILE\.android\ova-nequi-debug.keystore" -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
```

No ejecutar el comando si ese archivo ya existe. Conservar una copia privada y
segura del keystore: GitHub no permite recuperar el valor de un secreto después
de guardarlo. Para copiar su Base64 sin mostrarlo en pantalla, adaptar la ruta
según la clave elegida:

```powershell
$keystore = "$env:USERPROFILE\.android\ova-nequi-debug.keystore"
[Convert]::ToBase64String([IO.File]::ReadAllBytes($keystore)) | Set-Clipboard
```

En GitHub: **Settings > Secrets and variables > Actions > New repository
secret**, nombre `ANDROID_DEBUG_KEYSTORE_BASE64`, pegar desde el portapapeles
y guardar. Limpiar el portapapeles después y no enviar el secreto al asistente.

Las actualizaciones requieren el mismo applicationId y certificado, además de
una versión compatible. Si el APK ya instalado tiene otra firma, Android no lo
actualizará: antes de desinstalarlo, respaldar los datos locales que se quieran
conservar. Un APK de una ejecución anterior de GitHub normalmente tiene otra
firma. El script local sigue usando el keystore debug predeterminado del equipo;
para que sea compatible debe usar el mismo keystore que el secreto.
