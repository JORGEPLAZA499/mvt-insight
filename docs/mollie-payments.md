# Mollie Payments API v2 — cambio sin publicar

## Implementado
Tarjeta nueva exclusivamente Mollie checkout alojado. Plisio intacto. RPCs antiguos de creación Stripe/Revolut bloqueados; clientes históricos solo admiten GET. Conciliación histórica Stripe exige sesión pagada anterior al 2026-12-01 22:38 UTC, retorno /dashboard en dominio propio, titular existente e importe/moneda/entorno persistidos. Revolut conserva únicamente pedidos históricos y webhook firmado.

Diez paquetes en EUR: 98/196/294/392/490/588/686/784/882/980 créditos por 98/196/294/392/490/588/686/784/882/980 EUR. Catálogo Stripe live consultado sin modificarlo. No se habilita la oferta histórica de 100 créditos por 1 EUR.

API keys ligadas al perfil; profiles/me se consulta en servidor, perfil y entorno quedan persistidos. Webhook usa la clave del entorno guardado, vuelve a consultar el pago y comprueba id/referencia/perfil/modo/importe/moneda. Solo paid abona. SQL bloquea el pedido, inserta ledger único y actualiza saldo en la misma transacción; test separado por titular autorizado. Retornos solo lectura. Payload explícito sin identidad, correo, datos/rutas de análisis ni credenciales.

## Rutas
- Webhook: /api/public/payments/mollie-webhook (POST form id=tr_...; referencia opaca opcional en URL para recuperación de callback temprano).
- Preview estable: https://project--9a02aa66-84b2-4251-8832-d9d10e4c30cb-dev.lovable.app/api/public/payments/mollie-webhook
- Producción futura: https://spyware.rpjsoftware.com/api/public/payments/mollie-webhook
- Retorno: /dashboard?checkout=mollie&ref=spyfa_...

## Secretos
MOLLIE_SPYWARE_TEST_API_KEY y MOLLIE_SPYWARE_LIVE_API_KEY, claves API del perfil Mollie correcto. No se usa conector porque el usuario solicitó explícitamente claves por entorno del proyecto. No hace falta secreto de firma de webhook Mollie: su callback no es firmado; se autentica el estado con la reconsulta API.
MOLLIE_SPYWARE_TAX_READY=true solo después de confirmar fiscalidad real de RPJ. No se han creado ni solicitado claves en chat; guardarlas en Project Settings → Secrets.

## Fiscalidad pendiente
RPJ es vendedor directo. El checkout anterior activaba Managed Payments; catálogo consultado con tax_behavior unspecified y algunos recibos históricos incluían IVA. Se mantienen importes publicados finales sin añadir tipos inventados. No hay configuración verificable de registro IVA/VAT, OSS, localización fiscal del comprador ni emisión de factura fiscal RPJ (la cuenta tiene correo anónimo). Confirmar estos requisitos con asesoría y el procedimiento real de facturación antes de habilitar producción. Mollie procesa pagos, no sustituye esa responsabilidad. Sin clave live o validación fiscal, tarjeta no disponible y Plisio permanece disponible.

## Verificación ejecutada
- 25 pruebas Mollie de reglas y 12 regresiones Revolut: 37/37 superadas.
- 20 pruebas Mollie con base de datos real, dos titulares con sesión, RLS, SQL transaccional, concurrencia y balances fixture: 20/20 superadas. API Mollie simulada, sin cobros.
- 7 regresiones webhook Revolut con base de datos real y API simulada: 7/7 superadas.
- Compilación automática más reciente: build OK.
- Navegador autenticado: panel, aceptación legal y ventana con diez paquetes cargan; comprobación de tarjeta sin claves NO confirmada: respondió disponible inesperadamente y requiere auditar configuración efectiva del servidor. No se pulsó tarjeta ni Plisio y no hubo cargos.
- No se hizo checkout sandbox real ni extremo a extremo contra Mollie; falta resolver comprobación anterior y disponer de claves confirmadas.
- Frontend no publicado. No activar producción hasta cerrar pendientes.
