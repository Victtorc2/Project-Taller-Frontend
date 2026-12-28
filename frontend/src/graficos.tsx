import { useEffect, useState } from 'react'
import { message, query, request } from './api'
import type { Row } from './api'
import { Alert, Button, DataState, label, manager, money, shiftDay, today, useApp, useData } from './ui'

type Slice = { key: string; name: string; value: number; color: string }

const ORDER_COLORS: Record<string, string> = {
  diagnostico: '#3b82f6',
  espera_autorizacion: '#d97706',
  autorizada: '#0d9488',
  espera_repuesto: '#ea580c',
  reparacion: '#125c48',
  correccion: '#dc2626',
  terminada: '#16a34a',
  cerrada_sin_reparacion: '#64748b',
}

function monthRange(day: string) {
  const [year, month] = day.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const mm = String(month).padStart(2, '0')
  return { start: `${year}-${mm}-01`, end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}` }
}

function OrdersDonutChart({ orders }: { orders: Row[] }) {
  const [hovered, setHovered] = useState<string | null>(null)
  const counts = new Map<string, number>()
  for (const row of orders) {
    const key = String(row.status ?? 'otro')
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const slices: Slice[] = [...counts.entries()]
    .map(([key, value]) => ({ key, name: label(key), value, color: ORDER_COLORS[key] ?? '#64748b' }))
    .sort((a, b) => b.value - a.value)

  const total = slices.reduce((sum, item) => sum + item.value, 0)
  const active = slices.find(item => item.key === hovered)
  const radius = 64
  const circumference = 2 * Math.PI * radius

  if (!total) return <p className="empty">Aún no hay órdenes registradas para analizar.</p>

  const segments = slices.reduce<Array<Slice & { dash: number; offset: number }>>((acc, slice) => {
    const prev = acc.at(-1)
    const startOffset = prev ? prev.offset + (prev.value / total) * circumference : 0
    const fraction = slice.value / total
    const dash = Math.max(0, fraction * circumference - (slices.length > 1 ? 3 : 0))
    acc.push({ ...slice, dash, offset: startOffset })
    return acc
  }, [])

  return (
    <div className="donut-layout">
      <div className="donut-stage">
        <svg viewBox="0 0 168 168" className="donut-svg" role="img" aria-label="Distribución de órdenes de trabajo por estado">
          <circle cx="84" cy="84" r={radius} fill="none" stroke="#e9f1ec" strokeWidth="22" />
          {segments.map(slice => {
            const isHovered = hovered === slice.key
            return (
              <circle
                key={slice.key}
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={isHovered ? 26 : 22}
                strokeDasharray={`${slice.dash} ${circumference}`}
                strokeDashoffset={-slice.offset}
                transform="rotate(-90 84 84)"
                className="donut-slice"
                style={{ opacity: hovered && !isHovered ? 0.35 : 1 }}
                onMouseEnter={() => setHovered(slice.key)}
                onMouseLeave={() => setHovered(null)}
              />
            )
          })}
        </svg>
        <div className="donut-center">
          <strong>{active ? active.value : total}</strong>
          <span>{active ? `${Math.round((active.value / total) * 100)}%` : 'Órdenes'}</span>
          {active && <small>{active.name}</small>}
        </div>
      </div>
      <ul className="chart-legend">
        {slices.map(slice => {
          const pct = Math.round((slice.value / total) * 100)
          return (
            <li
              key={slice.key}
              className={hovered === slice.key ? 'active' : undefined}
              onMouseEnter={() => setHovered(slice.key)}
              onMouseLeave={() => setHovered(null)}
            >
              <span className="legend-dot" style={{ background: slice.color }} />
              <span className="legend-name">{slice.name}</span>
              <strong>{slice.value}</strong>
              <small>{pct}%</small>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function FinanceBarsChart({ report }: { report: Row }) {
  const [hovered, setHovered] = useState<string | null>(null)
  const items = [
    { key: 'sales', label: 'Autorizado', value: Number(report.sales_authorized ?? 0), color: '#125c48' },
    { key: 'cash', label: 'Cobrado neto', value: Number(report.cash_collected_net ?? 0), color: '#16a34a' },
    { key: 'outstanding', label: 'Por cobrar', value: Number(report.outstanding_at_period_end ?? 0), color: '#d97706' },
    { key: 'parts', label: 'Repuestos', value: Number(report.parts_received_net_cost ?? 0), color: '#2563eb' },
    { key: 'expenses', label: 'Otros egresos', value: Number(report.other_expenses_net ?? 0), color: '#dc2626' },
  ]
  const max = Math.max(...items.map(item => item.value), 1)
  const partial = Number(report.partial_result ?? 0)

  return (
    <div className="bars-chart">
      <div className="bars-list">
        {items.map(item => {
          const width = item.value > 0 ? Math.max(6, Math.round((item.value / max) * 100)) : 0
          return (
            <div
              key={item.key}
              className={'bar-row ' + (hovered === item.key ? 'active' : '')}
              onMouseEnter={() => setHovered(item.key)}
              onMouseLeave={() => setHovered(null)}
            >
              <div className="bar-meta">
                <span>{item.label}</span>
                <strong>{money(item.value)}</strong>
              </div>
              <div className="bar-track" aria-hidden="true">
                <div className="bar-fill" style={{ width: `${width}%`, background: item.color }} />
              </div>
            </div>
          )
        })}
      </div>
      <div className={'chart-footer-pill ' + (partial >= 0 ? 'good' : 'warn')}>
        <span>Resultado parcial del mes</span>
        <strong>{money(partial)}</strong>
      </div>
    </div>
  )
}

function StockBarsChart({ parts }: { parts: Row[] }) {
  const sorted = [...parts]
    .sort((a, b) => Number(a.stock ?? 0) - Number(b.stock ?? 0))
    .slice(0, 5)
  const max = Math.max(...sorted.map(item => Number(item.stock ?? 0)), 1)

  if (!sorted.length) return <p className="empty">No hay repuestos registrados en inventario.</p>

  return (
    <div className="bars-chart">
      <div className="bars-list">
        {sorted.map(part => {
          const stock = Number(part.stock ?? 0)
          const color = stock === 0 ? '#dc2626' : stock <= 5 ? '#d97706' : '#125c48'
          const width = stock > 0 ? Math.max(8, Math.round((stock / max) * 100)) : 0
          return (
            <div key={String(part.id)} className="bar-row">
              <div className="bar-meta">
                <span className="truncate">{String(part.name)}</span>
                <strong>{stock} und.</strong>
              </div>
              <div className="bar-track" aria-hidden="true">
                <div className="bar-fill" style={{ width: `${width}%`, background: color }} />
              </div>
            </div>
          )
        })}
      </div>
      <div className="chart-footer-pill">
        <span>Repuestos sin stock</span>
        <strong>{parts.filter(item => Number(item.stock ?? 0) === 0).length}</strong>
      </div>
    </div>
  )
}

type DayPoint = { day: string; short: string; total: number; active: number; cancelled: number }

function WeeklyAgendaAreaChart({ points, currentDay }: { points: DayPoint[]; currentDay: string }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const width = 340
  const height = 165
  const padX = 26
  const padTop = 20
  const padBottom = 28
  const innerW = width - padX * 2
  const innerH = height - padTop - padBottom
  const maxVal = Math.max(...points.map(p => p.total), 3)

  const coords = points.map((p, index) => {
    const x = padX + (points.length > 1 ? (index / (points.length - 1)) * innerW : innerW / 2)
    const y = padTop + innerH - (p.total / maxVal) * innerH
    return { ...p, x, y }
  })

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
  const focus = hovered != null ? coords[hovered] : null
  const weekTotal = points.reduce((sum, p) => sum + p.total, 0)
  const activeTotal = points.reduce((sum, p) => sum + p.active, 0)

  return (
    <div className="area-chart">
      <svg viewBox={`0 0 ${width} ${height}`} className="area-svg" role="img" aria-label="Tendencia semanal de citas">
        <defs>
          <linearGradient id="agendaAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#125c48" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#125c48" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map(ratio => {
          const y = padTop + innerH * (1 - ratio)
          const tick = Math.round(maxVal * ratio)
          return (
            <g key={ratio}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#e4ece7" strokeDasharray="3 3" />
              <text x={padX - 6} y={y + 3} textAnchor="end" className="chart-axis-text">{tick}</text>
            </g>
          )
        })}
        <path d={areaPath} fill="url(#agendaAreaFill)" />
        <path d={linePath} fill="none" stroke="#125c48" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {coords.map((pt, index) => {
          const isToday = pt.day === currentDay
          const isHover = hovered === index
          return (
            <g
              key={pt.day}
              className="area-point-group"
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
            >
              <rect x={pt.x - 22} y={padTop} width="44" height={innerH + padBottom} fill="transparent" />
              {(isToday || isHover) && (
                <line x1={pt.x} y1={padTop} x2={pt.x} y2={padTop + innerH} stroke={isHover ? '#125c48' : '#a2e2b9'} strokeWidth="1.5" strokeDasharray="2 2" />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHover ? 6 : isToday ? 5 : 4}
                fill={isToday ? '#a2e2b9' : '#ffffff'}
                stroke="#125c48"
                strokeWidth="2.5"
              />
              <text x={pt.x} y={height - 8} textAnchor="middle" className={'chart-axis-text ' + (isToday ? 'today' : '')}>
                {pt.short}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="chart-footer-pill">
        {focus ? (
          <>
            <span>{focus.short} ({focus.day.slice(5)}) · {focus.active} activas / atendidas</span>
            <strong>{focus.total} cita(s)</strong>
          </>
        ) : (
          <>
            <span>Total semana · {activeTotal} activas / atendidas</span>
            <strong>{weekTotal} cita(s)</strong>
          </>
        )}
      </div>
    </div>
  )
}

export function DashboardCharts() {
  const { user, revision } = useApp()
  const isManager = manager(user)
  const currentDay = today()
  const { start, end } = monthRange(currentDay)

  const orders = useData<Row[]>('/orders?limit=100')
  const report = useData<Row>(isManager ? query('/reports', { frequency: 'mensual', start_date: start, end_date: end }) : undefined)
  const parts = useData<Row[]>(!isManager ? '/parts?limit=100' : undefined)

  const [weekPoints, setWeekPoints] = useState<DayPoint[]>()
  const [weekError, setWeekError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const weekday = new Date(currentDay + 'T12:00:00Z').getUTCDay()
    const monday = shiftDay(currentDay, -((weekday + 6) % 7))
    const labels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
    Promise.all(
      labels.map((short, index) => {
        const day = shiftDay(monday, index)
        return request<Row[]>(query('/appointments', { day, limit: 100 }), 'GET', undefined, controller.signal)
          .then(rows => ({
            day,
            short,
            total: rows.length,
            active: rows.filter(r => ['programada', 'confirmada', 'atendida'].includes(String(r.status))).length,
            cancelled: rows.filter(r => ['cancelada', 'no_asistio'].includes(String(r.status))).length,
          }))
      }),
    )
      .then(result => { if (!controller.signal.aborted) { setWeekPoints(result); setWeekError('') } })
      .catch(err => { if (!controller.signal.aborted) setWeekError(message(err)) })
    return () => controller.abort()
  }, [currentDay, revision])

  return (
    <section className="charts-grid" aria-label="Indicadores visuales para toma de decisiones">
      <article className="panel chart-card">
        <header className="chart-head">
          <div>
            <span className="chart-eyebrow">Operación · Dona</span>
            <h2>Órdenes por estado</h2>
            <p className="chart-subtitle">Detecta cuellos de botella en el taller</p>
          </div>
          <Button secondary to="/ordenes">Órdenes</Button>
        </header>
        <DataState state={orders}>
          {orders.data && <OrdersDonutChart orders={orders.data} />}
        </DataState>
      </article>

      <article className="panel chart-card">
        <header className="chart-head">
          <div>
            <span className="chart-eyebrow">{isManager ? 'Finanzas · Barras' : 'Inventario · Barras'}</span>
            <h2>{isManager ? 'Balance del mes' : 'Stock de repuestos'}</h2>
            <p className="chart-subtitle">
              {isManager ? 'Comparativa de ingresos, cobros y costos' : 'Repuestos con menor disponibilidad'}
            </p>
          </div>
          <Button secondary to={isManager ? '/cierres' : '/repuestos'}>{isManager ? 'Reportes' : 'Inventario'}</Button>
        </header>
        {isManager ? (
          <DataState state={report}>
            {report.data && <FinanceBarsChart report={report.data} />}
          </DataState>
        ) : (
          <DataState state={parts}>
            {parts.data && <StockBarsChart parts={parts.data} />}
          </DataState>
        )}
      </article>

      <article className="panel chart-card">
        <header className="chart-head">
          <div>
            <span className="chart-eyebrow">Demanda · Área</span>
            <h2>Citas de la semana</h2>
            <p className="chart-subtitle">Distribución de carga de lunes a sábado</p>
          </div>
          <Button secondary to="/agenda">Agenda</Button>
        </header>
        {weekError ? (
          <Alert>{weekError}</Alert>
        ) : !weekPoints ? (
          <p className="muted" role="status">Cargando información…</p>
        ) : (
          <WeeklyAgendaAreaChart points={weekPoints} currentDay={currentDay} />
        )}
      </article>
    </section>
  )
}
