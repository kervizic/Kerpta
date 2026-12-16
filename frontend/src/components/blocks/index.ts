// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Kit de blocs Kerpta (spec 19, section 3). Les pages n'importent que d'ici.

export { Button, IconButton, type ButtonProps, type ButtonVariant, type IconButtonProps } from './Button'
export { Page, PageTitle, type PageProps } from './Page'
export { Section, type SectionProps } from './Section'
export {
  DataList,
  type BulkAction,
  type DataColumn,
  type DataListPagination,
  type DataListProps,
  type FilterDef,
  type FilterValue,
  type FilterValues,
  type MobileSlot,
  type SortState,
} from './DataList'
export { Overlay, ConfirmDialog, type OverlayProps, type OverlaySize, type ConfirmDialogProps } from './Overlay'
export { Field, FieldGrid, type FieldProps } from './Field'
export {
  TextInput,
  NumberInput,
  MoneyInput,
  DateInput,
  SelectInput,
  NO_VALUE,
  ComboboxInput,
  TextareaInput,
  SwitchInput,
  type Option,
} from './controls'
export { LineEditor, type LineEditorProps, type ProductOption } from './LineEditor'
export { emptyEditorLine, DEFAULT_LINE_COLUMNS, type EditorLine, type LineColumn } from '@/lib/documentLines'
export { Totals, type TotalsProps } from './Totals'
export { StatusBadge, ToneBadge, type StatusBadgeProps, type ToneBadgeProps } from './StatusBadge'
export { Money, DateText, parseISODate, toISODate, type MoneyProps, type DateTextProps } from './Money'
export { SettingsList, type SettingsListProps } from './SettingsList'
export {
  EmptyState,
  ErrorState,
  SectionSkeleton,
  Skeleton,
  type EmptyStateProps,
  type ErrorStateProps,
  type SectionSkeletonProps,
  type SkeletonProps,
} from './States'
export { Toaster, toast } from './Toast'
export { Tabs, type TabOption, type TabsProps } from './Tabs'
export { FileDrop, FileButton, IMAGE_OR_PDF, type FileDropProps, type FileButtonProps } from './FileInput'
export { Notice, type NoticeProps } from './Notice'
export { DescriptionList, NOT_PROVIDED, type DescriptionItem, type DescriptionListProps } from './DescriptionList'
export { Meter, type MeterProps } from './Meter'
export { ProgressLineEditor, type ProgressLineEditorProps } from './ProgressLineEditor'
export { useSaveStatus, useCheckedCommit, SaveIndicator, CommitInput, CommitMoneyInput, CommitTextarea, type SaveStatus } from './AutoSave'
export { ChoiceList, type Choice, type ChoiceListProps } from './ChoiceList'
export { SuggestInput, type SuggestInputProps } from './SuggestInput'
export { TextLink } from './TextLink'
export { AppLink, type AppLinkProps } from './AppLink'
export { PickList, type PickGroup, type PickListProps, type PickOption } from './PickList'
export { FilePreview, type FilePreviewProps } from './FilePreview'
export { CodeBlock, type CodeBlockProps } from './CodeBlock'
export { SwitchList, type SwitchListProps, type SwitchOption } from './SwitchList'
export { Disclosure, type DisclosureProps } from './Disclosure'
export { Bars, type BarPoint, type BarsProps } from './Bars'
export { SettingRow, type SettingRowProps } from './SettingRow'
export { ColorInput, type ColorInputProps } from './ColorInput'
