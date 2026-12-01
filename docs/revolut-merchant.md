# Revolut Merchant (tarjeta) — estado y activación

## Qué hace
- Compras nuevas con tarjeta vía Hosted Checkout de Revolut (`checkout_url` oficial), API `2026-10-06`.
- Paquetes 1–10 análisis × 98 créditos; precio fijo 1 crédito = 1,00 € (98 € por análisis), calculado y validado en servidor.
- A Revolut solo se envía: importe, `EUR`, descripción genérica ("N x 98 créditos"), `merchant_order_data.reference` opaca (`spyfa_` + 32 hex) y `redirect_url` a dominio propio. Nunca usuario, correo, código ni datos de análisis.
- Abono: solo el webhook firmado (HMAC-SHA256 sobre `v1.{timestamp}.{raw body}`, tolerancia 5 min, antireplay por digest), tras reconsultar `GET /orders/{id}` con la clave del mismo entorno y comprobar id, referencia, `state=completed`, importe, moneda y `outstanding_amount=0`. La función SQL `revolut_apply_completed_order` bloquea la fila y abona una sola vez.
- Pedidos que no están en `revolut_orders` del mismo entorno (otras tiendas del merchant) se ignoran con 200.
- Sandbox: solo cuentas en `payment_test_accounts`; los créditos van a `revolut_sandbox_credits` (no utilizables). Nunca tocan `accounts.credits`.
- Stripe: historial y webhook intactos; checkout Stripe sigue para usuarios reales mientras el gate esté apagado. Plisio sin cambios.

## Webhooks (registrar en Revolut con eventos ORDER_COMPLETED, ORDER_AUTHORISED, ORDER_CANCELLED, ORDER_FAILED)
- Sandbox (sin publicar, último build de vista previa): `https://project--9a02aa66-84b2-4251-8832-d9d10e4c30cb-dev.lovable.app/api/public/payments/revolut-webhook?env=sandbox`
- Live (requiere publicar): `https://spyware.rpjsoftware.com/api/public/payments/revolut-webhook?env=live`

## Secretos (server-only)
`REVOLUT_SANDBOX_API_KEY`, `REVOLUT_SANDBOX_WEBHOOK_SECRET`, `REVOLUT_LIVE_API_KEY`, `REVOLUT_LIVE_WEBHOOK_SECRET`, gate `REVOLUT_LIVE_ENABLED=true`.

## Modo (servidor, `resolveCardMode`)
- Gate != `true` → Stripe (rollout actual); cuentas de prueba con secretos sandbox → Revolut sandbox.
- Gate `true` + secretos live → solo Revolut live; Stripe checkout rechaza en servidor.
- Gate `true` sin secretos live → tarjeta no disponible (sin fallback silencioso).

## Fiscalidad — VALIDAR ANTES DE LIVE
Stripe usaba Managed Payments (Stripe como merchant of record, `automatic_tax`, tax_code `txcd_10103001`, `tax_behavior` sin especificar). Sesiones reales observadas: en live 1,00 € total con 0,19 € de IVA incluido; en sandbox hubo una sesión de 588 € cobrada como 711,48 € (IVA añadido). Es decir, el precio efectivo variaba según el comprador y Stripe emitía recibos/gestionaba IVA.
Revolut NO es merchant of record ni calcula IVA: cobrará exactamente 98,00 € por análisis (IVA incluido de facto). El vendedor pasa a ser responsable de IVA/OSS, facturas y recibos. Confirmar con asesoría antes de activar el gate.
