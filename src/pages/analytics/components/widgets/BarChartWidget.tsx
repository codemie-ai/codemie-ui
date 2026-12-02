// Copyright 2026 EPAM Systems, Inc. ("EPAM")
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ChartOptions,
  type Chart as ChartInstance,
} from 'chart.js'
import ChartDataLabels from 'chartjs-plugin-datalabels'
import { DateTime } from 'luxon'
import {
  FC,
  useEffect,
  useState,
  useMemo,
  useRef,
  useId,
  ReactNode,
  type KeyboardEvent,
} from 'react'
import { Bar } from 'react-chartjs-2'
import { useSnapshot } from 'valtio'

import { analyticsStore } from '@/store/analytics'
import type {
  AnalyticsPaginatedRequestParams,
  TabularMetricType,
  TabularResponse,
} from '@/types/analytics'
import { formatMetricValue, toSeriesPoint } from '@/utils/analyticsFormatters'
import { generateChartColors } from '@/utils/chartColors'
import { getTailwindColor } from '@/utils/tailwindColors'

import AnalyticsWidget from '../AnalyticsWidget'
import ChartLegend, { type ChartLegendItem } from './ChartLegend'

// Register Chart.js components
ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ChartDataLabels)

/** The chart elements a keyboard-focused bucket highlights: its bar in every dataset. */
export const activeElementsFor = (index: number, datasetCount: number) =>
  Array.from({ length: datasetCount }, (_, datasetIndex) => ({ datasetIndex, index }))

/** A second bar per category, drawn beside the first (grouped, not stacked). */
interface SecondarySeries {
  valueField: string
  label: string
  color: string
}

interface BarChartWidgetProps {
  metricType?: TabularMetricType
  title: string
  description?: string
  valueField: string
  labelField: string
  yAxisLabel: string
  yAxisInteger?: boolean
  filters?: AnalyticsPaginatedRequestParams
  extraParams?: AnalyticsPaginatedRequestParams
  expandable?: boolean
  horizontal?: boolean
  actions?: ReactNode
  legendItems?: ChartLegendItem[]
  colorByLabel?: (label: string, index: number) => string
  /** Row field used as the color key passed to colorByLabel (defaults to labelField) */
  colorIdField?: string
  dataOverride?: TabularResponse | null
  /** What one bar covers; a week is named in tooltip titles and keyboard instructions. */
  bucketUnit?: 'day' | 'week'
  /** Optional second series; when set the chart shows a legend and one tooltip line per series. */
  secondarySeries?: SecondarySeries
  /** Reshapes fetched rows before drawing (e.g. reorder or fill missing buckets). Pass a stable reference. */
  transformData?: (data: TabularResponse) => TabularResponse
  /** Time zone for date-only daily buckets; omitted to keep the current local-time behavior. */
  dateTimeZone?: string
  /** Shorter chart height for compact, single-card layouts. */
  chartHeight?: 'compact' | 'default'
  /** Custom empty state for charts whose empty case needs metric-specific copy. */
  emptyState?: ReactNode
  /** Optional arrow-key data navigator with a matching Chart.js tooltip. */
  keyboardDataPoints?: { label: string; value: string }[]
  /** Use the axis and bar styling shared with the Analytics Insights stacked chart. */
  styleVariant?: 'default' | 'insights'
}

const CHART_HEIGHT_CLASS = { compact: 'h-56', default: 'h-[400px]' } as const

/**
 * Bar chart widget component for time-series data
 * Displays daily analytics data as a bar chart
 */
const BarChartWidget: FC<BarChartWidgetProps> = ({
  metricType,
  title,
  description,
  valueField,
  labelField,
  yAxisLabel,
  yAxisInteger,
  filters,
  extraParams,
  expandable,
  horizontal = false,
  actions,
  legendItems,
  colorByLabel,
  colorIdField,
  dataOverride,
  secondarySeries,
  bucketUnit = 'day',
  transformData,
  dateTimeZone,
  chartHeight = 'default',
  emptyState,
  keyboardDataPoints,
  styleVariant = 'default',
}) => {
  const { loading, error } = useSnapshot(analyticsStore)
  const [data, setData] = useState<TabularResponse | null>(dataOverride ?? null)
  const chartRef = useRef<ChartInstance<'bar'> | null>(null)
  const keyboardInstructionsId = useId()
  const [activeKeyboardPoint, setActiveKeyboardPoint] = useState(0)
  const shouldFormatLabelsAsDates = labelField === 'date' || labelField.endsWith('_date')

  useEffect(() => {
    if (dataOverride) {
      setData(dataOverride)
      return
    }

    if (!metricType) return

    const fetchData = async () => {
      // Fetch all records without pagination (backend returns up to 10k days)
      const result = await analyticsStore.fetchTabularData(metricType, {
        ...filters,
        ...extraParams,
      })
      if (result) {
        setData(transformData ? transformData(result) : result)
      }
    }

    fetchData().catch(console.error)
  }, [metricType, filters, extraParams, dataOverride, transformData])

  // Extract labels (dates) and values from data
  const labels =
    data?.data.rows.map((row) => {
      const label = row[labelField]
      if (typeof label === 'string') {
        if (!shouldFormatLabelsAsDates) {
          return label
        }

        const date = DateTime.fromISO(label, { zone: dateTimeZone })
        if (date.invalid) return label
        return date.toLocaleString({ month: 'short', day: 'numeric' })
      }
      if (typeof label === 'number') {
        return String(label)
      }
      return 'Unknown'
    }) ?? []

  // A null cell is a figure nobody could produce: it stays null so Chart.js draws no bar, where 0
  // would draw it as a measured zero.
  const values = data?.data.rows.map((row) => toSeriesPoint(row[valueField])) ?? []
  const secondaryValues = secondarySeries
    ? data?.data.rows.map((row) => toSeriesPoint(row[secondarySeries.valueField])) ?? []
    : null
  const yAxisLabelValue = data?.data.columns.find((c) => c.id === yAxisLabel)?.label
  const valueFormat = data?.data.columns.find((c) => c.id === valueField)?.format
  const secondaryFormat = secondarySeries
    ? data?.data.columns.find((c) => c.id === secondarySeries.valueField)?.format
    : undefined

  const barColor = getTailwindColor('--colors-surface-specific-charts-bar-background', '#06B6D4')
  const gridColor = getTailwindColor(
    '--colors-surface-specific-charts-bar-grid',
    'rgba(255, 255, 255, 0.1)'
  )
  const textColor = getTailwindColor('--colors-text-secondary', '#9CA3AF')
  const palette = useMemo(() => generateChartColors(labels.length), [labels.length])

  const barColors = labels.map((label, index) => {
    const colorId = colorIdField ? data?.data.rows[index]?.[colorIdField] : undefined
    // Only scalar ids make a colour key; anything else would stringify to "[object Object]".
    const colorKey =
      typeof colorId === 'string' || typeof colorId === 'number' ? String(colorId) : label
    return colorByLabel?.(colorKey, index) || palette[index] || barColor
  })

  const chartData = useMemo(
    () => ({
      labels,
      datasets: [
        {
          // With two series the legend names this one, so it gets the readable column label.
          label: secondarySeries ? yAxisLabelValue ?? yAxisLabel : yAxisLabel,
          data: values,
          backgroundColor: barColors,
          borderColor: barColors,
          borderWidth: 0,
          borderRadius: styleVariant === 'insights' ? 2 : 6,
          barPercentage: 0.9,
          categoryPercentage: 0.95,
        },
        ...(secondarySeries && secondaryValues
          ? [
              {
                label: secondarySeries.label,
                data: secondaryValues,
                backgroundColor: secondarySeries.color,
                borderColor: secondarySeries.color,
                borderWidth: 0,
                borderRadius: styleVariant === 'insights' ? 2 : 6,
                barPercentage: 0.9,
                categoryPercentage: 0.95,
              },
            ]
          : []),
      ],
    }),
    [labels, values, secondaryValues, secondarySeries, yAxisLabel, yAxisLabelValue, barColors]
  )

  let maxTicksLimit: number | undefined = horizontal ? undefined : 20
  if (!horizontal && styleVariant === 'insights') {
    maxTicksLimit = Math.min(labels.length, labels.length <= 14 ? 14 : 10)
  }

  const chartOptions: ChartOptions<'bar'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: horizontal ? 'y' : 'x',
      // With two series the tooltip lists both figures of the hovered bucket.
      ...(secondarySeries ? { interaction: { mode: 'index' as const, intersect: false } } : {}),
      plugins: {
        legend: secondarySeries
          ? { display: true, position: 'top', align: 'end', labels: { color: textColor } }
          : { display: false },
        datalabels: {
          display: false,
        },
        tooltip: {
          backgroundColor: getTailwindColor(
            '--colors-surface-specific-charts-tooltip-background',
            '#1F2937'
          ),
          titleColor: getTailwindColor('--colors-text-specific-charts-tooltip-title', '#F9FAFB'),
          bodyColor: getTailwindColor('--colors-surface-specific-charts-tooltip-body', '#E5E7EB'),
          padding: 12,
          displayColors: false,
          callbacks: {
            title: (context) => {
              // Show original date from data
              const index = context[0].dataIndex
              const row = data?.data.rows[index]
              if (row) {
                const dateValue = row[labelField]
                if (typeof dateValue === 'string') {
                  if (!shouldFormatLabelsAsDates) return dateValue

                  const parsedDate = DateTime.fromISO(dateValue, { zone: dateTimeZone })

                  if (parsedDate.invalid) return dateValue
                  const formatted = parsedDate.toLocaleString({
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })
                  return bucketUnit === 'week' ? `Week of ${formatted}` : formatted
                }
              }
              return context[0].label
            },
            label: (context) => {
              const value = horizontal ? context.parsed.x : context.parsed.y
              if (secondarySeries) {
                const format = context.datasetIndex === 0 ? valueFormat : secondaryFormat
                return ` ${context.dataset.label}: ${formatMetricValue(value, format)}`
              }
              return ` ${yAxisLabelValue}: ${formatMetricValue(value, valueFormat)}`
            },
          },
        },
      },
      scales: {
        x: {
          beginAtZero: horizontal,
          grid: {
            display: styleVariant === 'insights' ? false : horizontal,
            color: horizontal ? gridColor : undefined,
            drawBorder: false,
          },
          ticks: {
            color: textColor,
            maxRotation:
              horizontal || (styleVariant === 'insights' && labels.length <= 14) ? 0 : 45,
            minRotation: horizontal || styleVariant === 'insights' ? 0 : 45,
            autoSkip: !horizontal,
            maxTicksLimit,
            callback: (value) => {
              if (typeof value === 'number') {
                if (horizontal) {
                  return yAxisInteger && !Number.isInteger(value) ? null : value.toLocaleString()
                }
                return labels[value] ?? value.toLocaleString()
              }
              return value
            },
          },
          border: {
            color: gridColor,
          },
        },
        y: {
          beginAtZero: !horizontal,
          grid: {
            color: horizontal ? undefined : gridColor,
            display: !horizontal && styleVariant !== 'insights',
            drawBorder: false,
          },
          ticks: {
            color: textColor,
            // A horizontal chart names one bar per row; skipping drops every other name.
            autoSkip: !horizontal,
            callback: (value) => {
              if (horizontal) {
                if (typeof value === 'number') {
                  return labels[value] ?? value.toLocaleString()
                }
                return value
              }
              if (typeof value === 'number') {
                return yAxisInteger && !Number.isInteger(value) ? null : value.toLocaleString()
              }
              return value
            },
          },
          border: {
            display: false,
          },
        },
      },
    }),
    [
      yAxisLabel,
      gridColor,
      textColor,
      data,
      labelField,
      horizontal,
      yAxisInteger,
      labels,
      shouldFormatLabelsAsDates,
      dateTimeZone,
      styleVariant,
      maxTicksLimit,
      secondarySeries,
      secondaryFormat,
      bucketUnit,
    ]
  )

  const hasData =
    values.length > 0 &&
    ([...values, ...(secondaryValues ?? [])].some((v) => v !== null && v !== 0) ||
      legendItems?.some((item) => Boolean(item.marker)))
  const keyboardPoint = keyboardDataPoints?.[activeKeyboardPoint]
  let chartAriaLabel: string | undefined
  if (keyboardPoint) chartAriaLabel = `${keyboardPoint.label}: ${keyboardPoint.value}`
  else if (keyboardDataPoints?.length) chartAriaLabel = title
  const showKeyboardTooltip = (index: number) => {
    const chart = chartRef.current
    if (!chart) return
    // An empty/null bucket has no bar to anchor the tooltip to; the readout still speaks.
    const anchor = chart.data.datasets
      .map(
        (_, datasetIndex) =>
          chart.getDatasetMeta(datasetIndex).data[index] as unknown as
            | { getCenterPoint: () => { x: number; y: number } }
            | undefined
      )
      .map((point) => point?.getCenterPoint())
      .find((center) => center && Number.isFinite(center.x) && Number.isFinite(center.y))
    if (!anchor) return
    const active = activeElementsFor(index, chart.data.datasets.length)
    const { x, y } = anchor
    chart.setActiveElements(active)
    chart.tooltip?.setActiveElements(active, { x, y })
    chart.update()
  }
  const hideKeyboardTooltip = () => {
    const chart = chartRef.current
    if (!chart) return
    chart.setActiveElements([])
    chart.tooltip?.setActiveElements([], { x: 0, y: 0 })
    chart.update()
  }
  const handleChartKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!keyboardDataPoints?.length) return
    let nextIndex: number | null = null
    if (event.key === 'ArrowLeft') nextIndex = Math.max(activeKeyboardPoint - 1, 0)
    else if (event.key === 'ArrowRight')
      nextIndex = Math.min(activeKeyboardPoint + 1, keyboardDataPoints.length - 1)
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = keyboardDataPoints.length - 1
    if (nextIndex === null) return
    event.preventDefault()
    setActiveKeyboardPoint(nextIndex)
    showKeyboardTooltip(nextIndex)
  }

  const renderChartContent = () => {
    if (!hasData) {
      return (
        <div
          className={`flex w-full ${CHART_HEIGHT_CLASS[chartHeight]} items-center justify-center text-text-quaternary`}
        >
          {emptyState ?? 'No data available'}
        </div>
      )
    }

    const bar = (
      <Bar
        ref={keyboardDataPoints?.length ? chartRef : undefined}
        data={chartData}
        options={chartOptions}
      />
    )

    return (
      <div className={`w-full ${CHART_HEIGHT_CLASS[chartHeight]} p-4`}>
        {keyboardDataPoints?.length ? (
          <button
            type="button"
            aria-label={chartAriaLabel}
            aria-describedby={keyboardInstructionsId}
            aria-keyshortcuts="ArrowLeft ArrowRight Home End"
            className="block h-full w-full cursor-default rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-secondary focus-visible:ring-inset"
            onFocus={() => showKeyboardTooltip(activeKeyboardPoint)}
            onBlur={hideKeyboardTooltip}
            onKeyDown={handleChartKeyDown}
          >
            {bar}
          </button>
        ) : (
          <div aria-label={chartAriaLabel} className="h-full w-full">
            {bar}
          </div>
        )}
        {keyboardPoint && (
          <span id={keyboardInstructionsId} className="sr-only" aria-live="polite">
            {keyboardPoint.label}: {keyboardPoint.value}. Use the left and right arrow keys to
            inspect {bucketUnit === 'week' ? 'weekly' : 'daily'} values, Home for the first{' '}
            {bucketUnit}, and End for the last {bucketUnit}.
          </span>
        )}
      </div>
    )
  }

  return (
    <AnalyticsWidget
      title={title}
      description={description}
      loading={metricType ? loading[metricType] : false}
      error={metricType ? error[metricType] : null}
      expandable={expandable}
      actions={actions}
    >
      {renderChartContent()}
      {legendItems && <ChartLegend items={legendItems} />}
    </AnalyticsWidget>
  )
}

export default BarChartWidget
