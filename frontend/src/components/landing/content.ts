// Kerpta - Application comptable web francaise
// Copyright (C) 2026 Emmanuel Kervizic
// Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

// Texte de la vitrine, ecrit dans le front (spec etape 6, Q2) : uniquement ce
// qui existe dans l'application, ni tarif, ni statistique. Icones des
// fonctionnalites : celles de la barre laterale.

import {
  BookOpen,
  Briefcase,
  Bug,
  ClipboardList,
  FileText,
  Github,
  Globe,
  Package,
  Receipt,
  Server,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react'

export const GITHUB_URL = 'https://github.com/kervizic/kerpta'

export const HERO = {
  title: 'La comptabilité française, enfin open source',
  subtitle: 'Hébergez chez vous : vos données restent les vôtres.',
  betaTitle: 'Application en cours de développement - bêta privée',
  betaText:
    "Kerpta est en cours de développement. L'inscription sera bientôt disponible. En attendant, le code source est accessible sur GitHub.",
  installLabel: "Voir l'installation",
  githubLabel: 'Voir sur GitHub',
}

export const FEATURES_TITLE = 'Fonctionnalités'
export const FEATURES_DESCRIPTION = "Ce que l'application fait aujourd'hui, en bêta."

export const FEATURES: readonly { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: FileText,
    title: 'Devis',
    text: "Rédigez vos devis, téléchargez-les en PDF et suivez leur statut jusqu'à l'acceptation.",
  },
  {
    icon: Receipt,
    title: 'Factures et avoirs Factur-X',
    text: 'Factures et avoirs en PDF Factur-X, avec les données structurées du profil EN 16931.',
  },
  {
    icon: ClipboardList,
    title: "Suivi d'exécution",
    text: 'Commandes, bons de livraison, attachements et situations, du devis à la facture.',
  },
  {
    icon: Briefcase,
    title: 'Contrats et situations',
    text: "Contrats clients rattachés à leurs devis, et situations d'avancement pour facturer au fil des travaux.",
  },
  {
    icon: UserRound,
    title: 'Clients et catalogue',
    text: "Fiches clients préremplies par la recherche d'entreprise, catalogue d'articles et de prestations.",
  },
  {
    icon: Sparkles,
    title: 'Import IA',
    text: "Déposez un PDF ou une image : l'IA en extrait les lignes, que vous relisez et rapprochez de votre catalogue.",
  },
]

export const UPCOMING = 'Achats, paie, comptabilité.'

export const INSTALL = {
  title: 'Installation',
  description: 'Kerpta est un logiciel libre sous licence AGPL-3.0 : installez votre propre instance avec Docker Compose.',
  requirements: [
    { icon: Server, label: 'VPS ou serveur Linux' },
    { icon: Package, label: 'Docker et Docker Compose' },
    { icon: Globe, label: 'Nom de domaine (facultatif)' },
  ] as readonly { icon: LucideIcon; label: string }[],
  sourceLabel: 'kervizic/kerpta sur GitHub',
  license: "Licence AGPL-3.0 : libre d'utilisation, de modification et de redistribution.",
  steps: [
    {
      title: 'Cloner le dépôt',
      code: `git clone ${GITHUB_URL}.git\ncd kerpta`,
    },
    {
      title: "Configurer l'environnement",
      code: 'cp .env.example .env\n# Éditez .env avec vos paramètres\n# (base de données, OAuth Google/Microsoft...)',
    },
    {
      title: 'Démarrer avec Docker',
      code: "docker compose up -d\n# L'application démarre sur http://localhost:3000",
    },
    {
      title: "Finaliser l'installation",
      code: "# Ouvrez http://localhost:3000/setup\n# Suivez l'assistant en 3 étapes :\n# 1. Base de données\n# 2. OAuth (Google, Microsoft...)\n# 3. Compte administrateur",
    },
  ],
}

export const FOOTER = {
  tagline: 'La comptabilité française, libre et open source.',
  trustpilot: { label: 'Évaluez-nous sur Trustpilot', href: 'https://fr.trustpilot.com/review/kerpta.fr' },
  links: [
    { icon: Github, label: 'GitHub', href: GITHUB_URL },
    { icon: BookOpen, label: 'Documentation', href: `${GITHUB_URL}/wiki` },
    { icon: Bug, label: 'Signaler un bug', href: `${GITHUB_URL}/issues` },
  ] as readonly { icon: LucideIcon; label: string; href: string }[],
  license: 'Licence AGPL-3.0 - © 2026 Kerpta',
}
