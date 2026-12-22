# Pago único «Desbloquear todo»

Producto no consumible de Google Play, sin suscripción ni RevenueCat. Mantener el ID histórico `desbloquear_todo` para preservar compras existentes. Paquete `com.kikocastellano.mundodesonidos`.

## Antes de distribuir una versión nueva

- El producto debe ser de compra única, opción **comprar**, activo en los países de distribución. No activar cantidad múltiple, alquiler ni consumo. El precio lo devuelve Google Play; no se codifica en la app.
- Añadir testers de licencia y probar el nuevo AAB vía prueba interna, con la misma firma y un versionCode superior al publicado.
- **Acceso de revisión:** el código universal anterior ya no desbloquea el producto. Antes de enviar la actualización, preparar en Play Console (Promociones) un código válido de un solo uso para el producto integrado, y comprobar que funciona con el flujo oficial de canje de Google Play. Actualizar Acceso a la aplicación con instrucciones claras para pasar la puerta parental y acceder a todos los contenidos sin pagar; comprobar que el mecanismo elegido es aceptado por los revisores. No distribuir esta rama si todavía no hay un método de revisión funcional.
- Comprobar la política de privacidad publicada, la declaración Seguridad de datos y Familias. Se desactiva el backup Android de la app; verificar migración y el comportamiento de transferencias entre dispositivos.
- No se envían tokens a un servidor propio. La validación es local contra Play Billing y no protege frente a una aplicación manipulada. Para seguridad completa, planificar backend con Google Play Developer API y notificaciones RTDN; las credenciales se guardan exclusivamente en servidor.

## Funcionamiento

- Toda compra, restauración y activación de prueba de 24 horas está detrás de la puerta para adultos.
- Estado explícito de compra completada y token obligatorio. No se consume el producto.
- Confirmación manual de las compras completadas sin confirmar. Reintento si falla.
- Consulta de compras al iniciar, regresar, recuperar red y periódicamente en primer plano.
- Una consulta exitosa sin el producto revoca el acceso; una consulta fallida o respuesta no reconocida conserva el último acceso.
- La caché privada Android permite acceso offline. Se conserva provisionalmente una compra de la versión antigua hasta consultar Play. No se debe transferir esta caché a otro dispositivo: restaurar en Google Play.
- El modo gratuito de 24 horas es local por instalación y no genera ningún cargo. Un retroceso del reloj no amplía la prueba; reinstalar puede permitir volver a probar. Sin servidor no se puede evitar completamente.
- El desbloqueo manual web solo está disponible en desarrollo Vite, no en el build distribuido.

## Pruebas

`npm run test:billing` (Node 22 actualizado), `npm run build`, `npm run test:e2e`, `npm run test:licenses`. Los tests billing simulan las respuestas de Play, no reemplazan las pruebas nativas.

En prueba interna, comprobar:
1. Compra aprobada y confirmada; cancelar, rechazar y recuperar compra pendiente.
2. Cerrar la app inmediatamente después del pago y recuperar/confirmar al iniciar.
3. Reembolso con revocación en Play Console y posterior sincronización; sin Internet conservar una compra válida.
4. Actualizar desde la versión previa con comprador existente, reinstalar y restaurar con la misma cuenta; probar cuenta distinta.
5. Restaurar cuando el catálogo no carga. Una restauración no debe provocar un cobro.
6. Ofertas vigentes/caducadas y moneda regional; comprobar precio del checkout.
7. Acceso directo a Premium, contenido bloqueado, prueba gratuita, navegación y salida de zona de adultos.
8. Verificar acceso de revisión con instrucciones actualizadas.
