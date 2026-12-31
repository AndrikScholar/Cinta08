# Cinta 08

**Graba una voz y conviértela en un mensaje de contestador, una transmisión de radio o una cinta VHS.** Todo el audio se procesa en el navegador.

[**Abrir el estudio ↗**](https://cinta08.vercel.app)　·　[Vista en móvil](docs/movil.png)　·　[Solucionar problemas de grabación](#si-no-se-oye-la-voz)

![Estudio Cinta 08 con el casete, los controles de sonido y la forma de onda de una grabación](docs/estudio.png)

## Escucha la diferencia

1. Pulsa **Probar con voz** para cargar el mensaje de ejemplo, o usa **Grabar voz** o **Cargar audio**.
2. Selecciona un efecto y alterna entre **Original** y **Con efecto** mientras escuchas.
3. Abre **Editar toma** para ajustar los límites, invertir el fragmento o suavizar los extremos.
4. Descarga el resultado en MP3 o WAV. El archivo original permanece intacto.

| Control | Opciones |
| --- | --- |
| Efectos | Grabadora clásica, radio AM, VHS, walkie-talkie, teléfono antiguo, casete gastado y arcade de 8 bits |
| Transporte | Tono de −12 a +12 semitonos y velocidad del 50 al 200 % |
| Textura | Filtros de graves y agudos, desgaste, ruido, cuantización a 8 bits y pitido inicial |
| Exportación | MP3 a 16, 32, 48 o 64 kbps y WAV PCM de 8 o 16 bits |
| Instalación | Aplicación web instalable en navegadores compatibles, con caché para trabajar sin conexión |

El sonido procesado es mono a 8 kHz. Es una decisión estética para recrear equipos de voz antiguos. Aumentar la tasa de bits de salida no recupera las frecuencias descartadas.

## Si no se oye la voz

- Prueba **Probar con voz** y pulsa reproducir. Si tampoco oyes la muestra, revisa la salida de audio, los auriculares y el volumen multimedia.
- Abre el sitio directamente en Chrome o Safari. Autoriza el micrófono en el navegador y en los ajustes del sistema.
- Graba unos segundos hablando. Observa el medidor debajo del casete. Si no se mueve, detén la grabación y elige otra entrada. Algunos navegadores solo muestran los nombres después del primer permiso.
- Si tienes auriculares Bluetooth, prueba a desconectarlos. Revisa el interruptor de silencio y cierra otras aplicaciones que estén usando la entrada.
- Si el nivel se mueve, compara la toma original con el efecto y restablece los ajustes. El medidor detecta energía sonora, no distingue la voz del ruido.

El editor descarta tomas prácticamente silenciosas y conserva la toma anterior. Para señales bajas aplica hasta 12× de ganancia a la copia procesada. Descarga tu trabajo antes de recargar la página.

## Cómo funciona

```text
Micrófono o archivo → Web Audio → Original
                              └→ Mono a 8 kHz → Edición y efectos → MP3 / WAV
```

La captura usa MediaRecorder. Un Web Worker aplica filtros, saturación, variación de velocidad de cinta y síntesis por solapamiento de ventanas. Otro codifica la descarga. El service worker almacena únicamente recursos de la aplicación y la muestra incluida. Las tomas personales no se envían al servidor ni se guardan en la caché.

## Desarrollo local

Sirve la raíz con Node.js y abre la dirección de localhost que aparezca en la terminal.

```sh
git clone https://github.com/AndrikScholar/Cinta08.git
cd Cinta08
npx --yes serve .
```

Para probar el micrófono desde otro dispositivo, usa HTTPS. La versión pública no necesita un servidor de procesamiento de audio ni claves de API.

### Pruebas de navegador

Con Google Chrome instalado, desde la raíz del repositorio ejecuta lo siguiente.

```sh
npm install --no-save --package-lock=false --prefix . playwright-core
node tests/browser.cjs
```

La prueba inicia un servidor local y simula cuatro entradas sin activar el micrófono físico. Comprueba la respuesta al silencio y a permisos denegados, la ganancia para señales débiles, las descargas, varios anchos de pantalla y la apertura sin conexión.

## Créditos

Diseño y desarrollo de [AndrikScholar](https://github.com/AndrikScholar). La demostración usa una voz sintética. La exportación MP3 incluye [lamejs 1.2.1](https://github.com/zhuker/lamejs), basado en [LAME](https://lame.sourceforge.io/), bajo LGPL. El codificador se distribuye por separado en `vendor/lame.min.js`.
