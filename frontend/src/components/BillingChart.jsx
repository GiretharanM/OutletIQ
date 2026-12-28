import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts'
import { formatINR, formatMonth } from '../utils/format'

function CustomTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null
  const d = payload[0].payload
  return (
    <div className="bg-navy-900 text-white rounded-xl px-3.5 py-2.5 shadow-xl text-xs border border-navy-700">
      <p className="font-bold mb-1">{formatMonth(d.month)} ({d.month})</p>
      {!d.has_record ? (
        <p className="text-slate-300">No billing record in dataset</p>
      ) : (
        <>
          <p className="tabular-nums">
            Value: <span className="font-semibold text-blue-300">{formatINR(d.value, false)}</span>
          </p>
          <p className="tabular-nums">
            Units: <span className="font-semibold">{d.units}</span>
          </p>
          {d.is_explicit_zero && (
            <p className="text-amber-300 mt-0.5">Explicit ₹0 billing row</p>
          )}
        </>
      )}
    </div>
  )
}

export default function BillingChart({ data = [] }) {
  const chartData = data.map((d) => ({
    ...d,
    label: formatMonth(d.month),
    displayValue: d.has_record ? d.value : 0,
  }))

  return (
    <div className="w-full h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v) => (v === 0 ? '₹0' : formatINR(v))}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: '#F1F5F9' }} />
          <Bar dataKey="displayValue" radius={[6, 6, 0, 0]} maxBarSize={44}>
            {chartData.map((entry, idx) => (
              <Cell
                key={idx}
                fill={
                  !entry.has_record
                    ? '#E2E8F0'
                    : entry.is_explicit_zero
                    ? '#F59E0B'
                    : idx === chartData.length - 1
                    ? '#2563EB'
                    : '#1E3A5F'
                }
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
