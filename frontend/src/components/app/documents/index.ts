// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Composants communs aux documents a lignes (devis, factures, documents
// d'execution) et aux contrats : meme en-tete, memes sections, meme pied.

export { ClientField, type ClientFieldProps } from './ClientField'
export { ProfileField, type ProfileFieldProps } from './ProfileField'
export { DocumentLinesSection, type DocumentLinesSectionProps } from './DocumentLinesSection'
export { DocumentSummarySection, type DocumentSummarySectionProps } from './DocumentSummarySection'
export { DocumentOptionsFields, type DocumentOptions, type DocumentOptionsFieldsProps } from './DocumentOptionsFields'
export { ObjectFrame, type ObjectFrameMode, type ObjectFrameProps } from './ObjectFrame'
export { DocumentFooter, type DocumentAction, type DocumentFooterProps } from './DocumentFooter'
export { useDocumentPanels } from './DocumentPanels'
export { ReadOnlyScope } from './ReadOnlyScope'
