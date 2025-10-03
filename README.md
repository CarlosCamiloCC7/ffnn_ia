# MVP Chat de Crédito de Consumo

Sistema conversacional tipo WhatsApp para precalificación de créditos de consumo, con selección de leads, slot-filling empático y cálculo de ofertas con scoring de riesgo básico.

## Características Principales

- **Selección de Leads**: Lista de ~20 leads sintéticos con datos variados por segmento
- **Insight Comercial**: Cada lead muestra nivel de actividad y rentabilidad esperada
- **Chat en Tiempo Real**: Interfaz estilo WhatsApp con conversación automática
- **Slot-Filling Inteligente**: Captura de datos con pauta empática y natural
- **Cálculo de Oferta**: Motor de reglas + scoring de riesgo básico
- **Respuestas IA**: Agente virtual en español usando OpenAI gpt-4o-mini
- **Extracción semántica**: El LLM etiqueta monto/ingreso/empleo en mensajes libres y valida consistencia
- **Razonamiento híbrido**: El asistente decide cuándo calcular oferta o escalar a un asesor mediante llamadas a funciones
- **Memoria contextual**: Cada conversación conserva historial, slots y ofertas para reanudar sin perder cercanía
- **Panel de contexto**: Encabezado de chat con actividad/rentabilidad del cliente, slots capturados y último estado de la simulación
- **Persistencia**: Base SQLite embebida (sql.js) persistida en el navegador
- **KPIs**: Telemetría de eventos para análisis

## Stack Técnico

- **Frontend**: React + TypeScript + Vite
- **Estilos**: Tailwind CSS
- **Base de Datos**: SQLite (sql.js + LocalStorage)
- **IA**: OpenAI gpt-4o-mini vía SDK oficial
- **Testing**: Vitest
- **Iconos**: Lucide React

## Estructura del Proyecto

```
src/
├── components/           # Componentes UI
│   ├── LeadTable.tsx    # Lista de leads
│   ├── ChatWindow.tsx   # Ventana de chat
│   └── MessageBubble.tsx # Burbujas de mensaje
├── services/            # Lógica de negocio
│   ├── LeadRepository.ts
│   ├── ConversationOrchestrator.ts
│   ├── OfferEngine.ts
│   ├── RiskScorer.ts
│   ├── LLMAdapter.ts (stub)
│   └── rules.ts
├── types/               # Definiciones TypeScript
└── __tests__/          # Tests unitarios
```

## Instalación

```bash
npm install
```

## Ejecución

```bash
npm run dev
```

La aplicación se ejecutará en `http://localhost:5173`

## Tests

```bash
npm test
```

### Cómo probar la memoria contextual

1. Inicia `npm run dev` y abre la app.
2. Selecciona un lead, entrega algunos datos y cierra la vista (o recarga la página).
3. Vuelve a ese lead: el asistente recordará nombre, slots capturados y el estado anterior.
4. Si ya hubo una oferta, la retomará y sugerirá el siguiente paso sin repetir preguntas.

### Limitaciones actuales

- La memoria persiste únicamente en el navegador (sql.js + cache en memoria). Si borras almacenamiento local se pierde el contexto.
- El test `OfferEngine` sigue marcando exceso de DTI con el dataset sintético; se mantiene como referencia para ajustar reglas en siguientes iteraciones.
- Respuestas automáticas no garantizan extracción perfecta cuando el usuario cambia varias veces el mismo dato; la heurística actual cubre casos comunes ("50mil", "no tengo otros créditos"), pero conviene validar manualmente antes de producción.

## Base de Datos

El proyecto usa una base SQLite embebida con las siguientes tablas:

- `leads`: Perfiles de leads sintéticos
- `conversations`: Estado conversacional
- `messages`: Mensajes del chat
- `events`: Telemetría y KPIs

Los datos se almacenan localmente en `localStorage` (no se requieren credenciales)

## Flujo Conversacional

1. **NEW → ENGAGED**: Selección de lead y saludo automático
2. **SLOTS_IN_PROGRESS**: Captura de datos (monto, ingreso, empleo, antigüedad, otros créditos)
3. **OFFER_SHOWN**: Cálculo y presentación de oferta
4. **CLOSED**: Cierre por handoff o no-respuesta

El orquestador usa un planificador determinista para decidir el siguiente paso (pedir slot pendiente o calcular oferta) y sólo recurre al LLM para redactar la respuesta con tono humano.

## Motor de Oferta

El `OfferEngine` calcula ofertas basándose en:

- Monto deseado
- Ingreso mensual
- Tipo de empleo (dependiente/independiente)
- Antigüedad laboral
- Otros créditos
- Relación con el banco (cliente/prospecto)

## Scoring de Riesgo

El `RiskScorer` evalúa:

- **DTI** (Debt-to-Income): Ratio cuota/ingreso
- **Estabilidad**: Antigüedad laboral
- **Relación**: Cliente vs prospecto
- **Empleo**: Dependiente vs independiente

Score < 55 → Ajustes en monto/plazo con explicación empática

## Políticas Bancarias y Memoria Conversacional

- Producto: **Crédito de Consumo Banco Andino** (Bs 5.000 - Bs 200.000)
- Ratio máximo cuota/ingreso: **30 %** (incluyendo otros créditos declarados)
- Tasas referencia anual: **18 % clientes**, **22 % prospectos** (+2 p.p. si es independiente)
- Plazo máximo: **60 meses** (se reduce a 24 si la antigüedad laboral < 3 meses)
- Todo mensaje de oferta incluye disclaimer y nota de políticas vigentes.

El orquestador mantiene una **memoria en caliente por conversación** (slots, mensajes, último estado y oferta). Si el usuario vuelve más tarde, la IA retoma el contexto sin pedir datos repetidos, personaliza el trato y recuerda el último paso.

## Reglas de Negocio

Configurables en `src/services/rules.ts`:

```typescript
{
  salario_minimo_nacional: 2362,
  tasa_base_cliente: 0.18,
  tasa_base_prospecto: 0.22,
  ajuste_independiente: 0.02,
  plazo_max_meses: 60,
  ratio_cuota_ingreso_max: 0.30,
  antiguedad_min_meses: 3,
}
```

## Hooks para Futuras Integraciones

### OpenAI LLM Adapter

El agente virtual ya consume la API de OpenAI (SDK oficial) usando el modelo `gpt-4o-mini` por defecto.

**Configuración en `.env.local`:**
```
VITE_OPENAI_API_KEY=tu_clave_aqui
# Opcional: VITE_OPENAI_MODEL=gpt-4o-mini
```

**Cómo se usa:**
- `ConversationOrchestrator` delega cada respuesta del agente a `LLMAdapter`, aportando historial, slots capturados y oferta sugerida.
- El modelo genera saludos, preguntas para completar datos y explicaciones de la oferta con tono empático.
- El mismo LLM extrae entidades (monto, ingreso, empleo, otros créditos) en JSON y valida la coherencia de los datos antes de simular la oferta.
- Se apoya en planificación híbrida: el LLM puede solicitar `compute_offer`, `clarify_slot` o `schedule_handoff`, mientras el motor determinista ejecuta la acción y registra la evidencia.
- Ante cualquier error de red/API se usa un mensaje fallback determinístico para mantener la conversación.

**Parámetros clave:**
- Temperatura base 0.6 (ajustable por llamada según el contexto).
- Respuestas limitadas a un máximo de tres oraciones en español latino neutro.
- Se puede sobrescribir el modelo con `VITE_OPENAI_MODEL` (ej. `gpt-4o` o `gpt-4.1-mini`).

### RAG (Retrieval-Augmented Generation)

**Preparación:**
- Crear carpeta `/kb` con archivos Markdown de FAQs
- Función `retrieveFaq(query)` lista para integración con vector store
- Futuro: indexar con pgvector (Postgres) o Pinecone

### Fine-Tuning

**Dataset de entrenamiento:**
Las conversaciones se registran automáticamente en la base de datos. Para preparar fine-tuning:

1. Exportar conversaciones completas con `slots` y `outcome`
2. Formato: `{intent, slots, response, outcome}` en JSONL
3. Entrenar modelo para mejorar extracción de slots y tono empático

### MCP/Tools (Model Context Protocol)

**Schemas preparados:**
```typescript
compute_offer(slots)         // Calcular oferta
schedule_handoff(leadId)     // Agendar contacto con asesor
lookup_customer(telefono)    // Consultar base de clientes
```

Estos pueden exponerse como tools en el LLM adapter cuando se active.

## KPIs Disponibles

El sistema registra eventos en la tabla `events`:

- `contacted`: Lead contactado
- `replied`: Usuario respondió
- `slot_filled`: Slot capturado
- `offer_shown`: Oferta presentada
- `recalculated`: Recálculo solicitado
- `handoff_requested`: Derivación a asesor
- `nudge1`, `nudge2`, `nudge3`: Intentos de re-engagement
- `closed_no_response`: Cerrado por inactividad

## Tono Conversacional

El sistema usa plantillas variadas para:

- **Saludos rotados** (evita repetición)
- **Confirmaciones naturales** ("Perfecto, entonces...")
- **Preguntas contextuales** con justificación breve
- **Transparencia en ofertas** (disclaimer explícito)
- **Reajustes empáticos** cuando score < 55

**Ejemplo de diálogo:**

```
Agent: Hola María. Soy tu funcionario virtual, te acompaño a simular
       una oferta rápida y clara. ¿Te parece si empezamos?

User: sí

Agent: Para empezar, ¿qué monto te gustaría solicitar? (en Bs)

User: 15000

Agent: Perfecto. Ahora, ¿cuál es tu ingreso mensual aproximado?
       Así ajusto para que la cuota sea cómoda.

User: 5500

Agent: Gracias. ¿Trabajas como dependiente o independiente?

[... continúa hasta completar slots ...]

Agent: Con tu información, la estimación es:

       💰 Monto: 12,000 - 15,000 Bs
       📅 Plazo: 36 meses
       📊 Tasa desde: 18% anual
       💳 Cuota aprox: 543 Bs/mes

       ⚠️ Estimación referencial; no constituye propuesta formal.
       Sujeta a verificación y políticas vigentes.

       ¿Prefieres que te contacte un asesor o quieres que
       probemos con otros números?
```

## Compliance

- **Disclaimer obligatorio** en todas las ofertas
- Sin solicitud de documentos sensibles en MVP
- Sin links externos
- RLS habilitado (políticas públicas en MVP, restrictivas en producción)

## Próximos Pasos

1. Activar OpenAI LLM para generación dinámica
2. Implementar RAG con base de conocimiento
3. Entrenar modelo con fine-tuning de conversaciones reales
4. Añadir MCP tools para integraciones externas
5. Implementar cadencia de nudges (30s, 1min, 5min)
6. Dashboard de KPIs con métricas en tiempo real
7. Restringir políticas RLS por usuario en producción

## Licencia

MIT
