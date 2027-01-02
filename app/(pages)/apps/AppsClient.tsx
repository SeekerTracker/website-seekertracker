"use client"

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import styles from './page.module.css'
import RekeesAd from 'app/(components)/RekeesAd'
import Image from 'next/image'
import Backbutton from 'app/(components)/shared/Backbutton'
import {
    SOLANA_DAPP_STORE_OFFICIAL_APP_COUNT_FORMATTED,
    SOLANA_DAPP_STORE_OFFICIAL_CITATION,
} from 'app/(utils)/lib/dappStoreStats'
import { formatBytes, releaseApkSize } from 'app/(utils)/lib/formatBytes'
import { useMobileSearch } from 'app/(utils)/lib/useMobileSearch'

interface DApp {
    androidPackage: string
    status?: 'active' | 'removed' | string
    removedAt?: string | null
    firstSeenAt?: string | null
    rating?: {
        rating: number
        reviewsByRating?: number[]
    }
    lastRelease?: {
        displayName: string
        subtitle?: string
        description?: string
        updatedOn?: string
        newInVersion?: string
        privacyPolicyUrl?: string
        icon?: {
            uri: string
        }
        publisherDetails?: {
            name: string
            website?: string
            supportEmail?: string
            twitter?: string
            telegram?: string
            websiteOverride?: string
        }
        blurb?: string
        claimed?: boolean
        androidDetails?: {
            version: string
            versionCode?: number
            minSdk?: number
        }
        /** APK download size in bytes */
        apkSize?: number | null
        installFile?: { size?: number | null } | null
        files?: { size?: number | null; purpose?: string | null }[] | null
    }
}

type CatalogApp = DApp & { categories: string[] }

interface CategoryWithApps {
    category: {
        id: string
        name: string
    }
    dApps: {
        edges: Array<{
            node: DApp
        }>
    }
}

type SortOption = 'updated-desc' | 'newest' | 'rating-desc' | 'name-asc'
type StatusFilter = 'active' | 'removed' | 'all'

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
    { value: 'updated-desc', label: 'Recently updated' },
    { value: 'newest', label: 'Newest' },
    { value: 'rating-desc', label: 'Highest rated' },
    { value: 'name-asc', label: 'Name A–Z' },
]

const SEARCH_ATTRS = {
    autoCorrect: 'off' as const,
    autoCapitalize: 'none' as const,
    spellCheck: false as const,
    autoComplete: 'off' as const,
    enterKeyHint: 'search' as const,
}

function parseSort(value: string | null): SortOption {
    if (value === 'updated-desc' || value === 'newest' || value === 'rating-desc' || value === 'name-asc') {
        return value
    }
    return 'updated-desc'
}

function parseStatus(value: string | null): StatusFilter {
    if (value === 'removed' || value === 'all') return value
    return 'active'
}


function publisherName(app: DApp): string {
    return app.lastRelease?.publisherDetails?.name?.trim() || ''
}

function developerKey(name: string): string {
    return name.trim().toLowerCase()
}

type DeveloperOption = { name: string; count: number }

function DeveloperFilter({
    developers,
    selected,
    onSelect,
}: {
    developers: DeveloperOption[]
    selected: string
    onSelect: (name: string) => void
}) {
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('')
    const [highlight, setHighlight] = useState(0)
    const rootRef = useRef<HTMLDivElement>(null)
    const inputRef = useRef<HTMLInputElement>(null)
    const listRef = useRef<HTMLUListElement>(null)
    const selectedKey = developerKey(selected)
    const selectedOption = developers.find(d => developerKey(d.name) === selectedKey) ?? null
    const displayName = selectedOption?.name || selected

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase()
        if (!q) return developers
        return developers.filter(d => d.name.toLowerCase().includes(q))
    }, [developers, query])

    useEffect(() => {
        if (!open) return
        const onPointer = (e: MouseEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) {
                setOpen(false)
                setQuery('')
            }
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setOpen(false)
                setQuery('')
                inputRef.current?.blur()
            }
        }
        document.addEventListener('mousedown', onPointer)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('mousedown', onPointer)
            document.removeEventListener('keydown', onKey)
        }
    }, [open])

    useEffect(() => {
        if (!open) return
        const idx = filtered.findIndex(d => developerKey(d.name) === selectedKey)
        setHighlight(idx >= 0 ? idx + 1 : 0) // +1 for the "All developers" row
        // Only reset the highlight when the menu opens, not on each keystroke.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    useEffect(() => {
        if (!open || !listRef.current) return
        const el = listRef.current.querySelector('[data-active="true"]') as HTMLElement | null
        el?.scrollIntoView({ block: 'nearest' })
    }, [open, highlight, filtered])

    const commit = (name: string) => {
        onSelect(name)
        setOpen(false)
        setQuery('')
    }

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
            setOpen(true)
            e.preventDefault()
            return
        }
        if (!open) return
        const max = filtered.length // 0 = All, 1..n = filtered
        if (e.key === 'ArrowDown') {
            e.preventDefault()
            setHighlight(h => (h + 1) > max ? 0 : h + 1)
        } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setHighlight(h => (h - 1) < 0 ? max : h - 1)
        } else if (e.key === 'Enter') {
            e.preventDefault()
            if (highlight <= 0) commit('')
            else if (filtered[highlight - 1]) commit(filtered[highlight - 1].name)
        }
    }

    return (
        <div className={styles.developerControl} ref={rootRef}>
            <label className={styles.sortLabel} htmlFor="dapp-developer">Developer</label>
            <div className={styles.developerInputWrap}>
                <input
                    ref={inputRef}
                    id="dapp-developer"
                    type="text"
                    role="combobox"
                    aria-expanded={open}
                    aria-controls="dapp-developer-list"
                    aria-autocomplete="list"
                    aria-activedescendant={open ? (highlight <= 0 ? 'dapp-developer-all' : `dapp-developer-opt-${highlight - 1}`) : undefined}
                    className={styles.developerInput}
                    placeholder={displayName ? undefined : 'All developers'}
                    value={open ? query : displayName}
                    onChange={(e) => {
                        setQuery(e.target.value)
                        setOpen(true)
                        setHighlight(0)
                    }}
                    onFocus={() => {
                        setOpen(true)
                        setQuery('')
                    }}
                    onKeyDown={onKeyDown}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoComplete="off"
                />
                {selected ? (
                    <button
                        type="button"
                        className={styles.developerClear}
                        onClick={() => commit('')}
                        aria-label="Clear developer filter"
                    >
                        {'\u00d7'}
                    </button>
                ) : null}
                {open && (
                    <ul
                        ref={listRef}
                        id="dapp-developer-list"
                        role="listbox"
                        className={styles.developerMenu}
                        aria-label="Developers"
                    >
                        <li
                            id="dapp-developer-all"
                            role="option"
                            aria-selected={!selected}
                            data-active={highlight === 0 ? 'true' : undefined}
                            className={`${styles.developerOption} ${highlight === 0 ? styles.developerOptionActive : ''} ${!selected ? styles.developerOptionSelected : ''}`}
                            onMouseEnter={() => setHighlight(0)}
                            onMouseDown={(e) => {
                                e.preventDefault()
                                commit('')
                            }}
                        >
                            All developers
                            <span className={styles.developerCount}>{developers.length}</span>
                        </li>
                        {filtered.length === 0 ? (
                            <li className={styles.developerEmpty} role="presentation">No matching developers</li>
                        ) : filtered.map((d, i) => {
                            const isSelected = developerKey(d.name) === selectedKey
                            return (
                                <li
                                    key={d.name}
                                    id={`dapp-developer-opt-${i}`}
                                    role="option"
                                    aria-selected={isSelected}
                                    data-active={highlight === i + 1 ? 'true' : undefined}
                                    className={`${styles.developerOption} ${highlight === i + 1 ? styles.developerOptionActive : ''} ${isSelected ? styles.developerOptionSelected : ''}`}
                                    onMouseEnter={() => setHighlight(i + 1)}
                                    onMouseDown={(e) => {
                                        e.preventDefault()
                                        commit(d.name)
                                    }}
                                >
                                    <span className={styles.developerName}>{d.name}</span>
                                    <span className={styles.developerCount}>{d.count}</span>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </div>
        </div>
    )
}

function dateValue(value?: string | null): number {
    if (!value) return 0
    const t = new Date(value).getTime()
    return Number.isFinite(t) ? t : 0
}

function appDescription(app: DApp): string {
    const release = app.lastRelease
    if (!release) return ''
    const text = (release.subtitle || release.blurb || release.description || '').replace(/\s+/g, ' ').trim()
    return text
}

const AppsContent = () => {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [categories, setCategories] = useState<CategoryWithApps[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [selectedCategory, setSelectedCategory] = useState<string | null>(searchParams.get('category'))
    const [searchQuery, setSearchQuery] = useState(searchParams.get('q') ?? '')
    const mobileSearch = useMobileSearch()
    const [favorites, setFavorites] = useState<Set<string>>(new Set())
    const [showFavoritesOnly, setShowFavoritesOnly] = useState(searchParams.get('view') === 'favorites')
    const [sortBy, setSortBy] = useState<SortOption>(parseSort(searchParams.get('sort')))
    const [statusFilter, setStatusFilter] = useState<StatusFilter>(parseStatus(searchParams.get('status')))
    const [selectedDeveloper, setSelectedDeveloper] = useState(searchParams.get('developer') ?? '')
    const [activeCount, setActiveCount] = useState<number | null>(null)
    const [removedCount, setRemovedCount] = useState<number | null>(null)

    const filtersRef = useRef({
        searchQuery,
        selectedCategory,
        sortBy,
        statusFilter,
        showFavoritesOnly,
        selectedDeveloper,
    })
    filtersRef.current = {
        searchQuery,
        selectedCategory,
        sortBy,
        statusFilter,
        showFavoritesOnly,
        selectedDeveloper,
    }

    const writeUrl = useCallback((overrides: {
        q?: string
        category?: string | null
        sort?: SortOption
        status?: StatusFilter
        favorites?: boolean
        developer?: string
    } = {}) => {
        const cur = filtersRef.current
        const q = overrides.q !== undefined ? overrides.q : cur.searchQuery
        const category = overrides.category !== undefined ? overrides.category : cur.selectedCategory
        const sort = overrides.sort ?? cur.sortBy
        const status = overrides.status ?? cur.statusFilter
        const favoritesOnly = overrides.favorites !== undefined ? overrides.favorites : cur.showFavoritesOnly
        const developer = overrides.developer !== undefined ? overrides.developer : cur.selectedDeveloper

        const params = new URLSearchParams()
        if (q) params.set('q', q)
        if (category) params.set('category', category)
        if (developer) params.set('developer', developer)
        if (sort !== 'updated-desc') params.set('sort', sort)
        if (status !== 'active') params.set('status', status)
        if (favoritesOnly) params.set('view', 'favorites')

        const qs = params.toString()
        const next = qs ? `/dapps?${qs}` : '/dapps'
        const current = `${window.location.pathname}${window.location.search}`
        if (current !== next) {
            router.replace(next, { scroll: false })
        }
    }, [router])

    const applyCatalog = useCallback((data: any) => {
        const units = data.data?.explore?.units?.edges || []
        const categoryUnits = units
            .filter((edge: any) => edge.node.__typename === 'DAppsByCategoryUnit')
            .map((edge: any) => edge.node)

        if (categoryUnits.length === 0 || (data.totalApps ?? 0) === 0) {
            throw new Error('dApp catalog returned empty — try again in a moment')
        }

        setCategories(categoryUnits)
        setError(null)
        if (typeof data.activeCount === 'number') setActiveCount(data.activeCount)
        if (typeof data.removedCount === 'number') setRemovedCount(data.removedCount)
        try {
            // Only cache active catalog for instant paint
            if ((data.statusFilter || 'active') === 'active') {
                sessionStorage.setItem(
                    'dappstore-catalog-v3',
                    JSON.stringify({
                        ts: Date.now(),
                        totalApps: data.totalApps,
                        activeCount: data.activeCount,
                        removedCount: data.removedCount,
                        data: data.data,
                    })
                )
            }
        } catch {
            /* quota / private mode */
        }
    }, [])

    const fetchCatalog = useCallback(async (opts?: { soft?: boolean; status?: StatusFilter }) => {
        const st = opts?.status ?? statusFilter
        try {
            if (!opts?.soft) {
                setLoading(true)
                setError(null)
            }
            const qs = new URLSearchParams()
            if (st && st !== 'active') qs.set('status', st)
            const url = `/api/dappstore${qs.toString() ? `?${qs}` : ''}`
            const response = await fetch(url, {
                cache: opts?.soft ? 'no-cache' : 'default',
            })
            const data = await response.json()

            if (!response.ok || data.error) {
                throw new Error(data.detail || data.error || `Catalog failed (${response.status})`)
            }

            applyCatalog({ ...data, statusFilter: st })
        } catch (err) {
            if (!opts?.soft) {
                setError(err instanceof Error ? err.message : 'Failed to fetch apps')
            }
        } finally {
            setLoading(false)
        }
    }, [applyCatalog, statusFilter])

    // Instant paint from sessionStorage (active only), then revalidate
    useEffect(() => {
        if (statusFilter !== 'active') {
            void fetchCatalog({ status: statusFilter })
            return
        }
        try {
            const raw = sessionStorage.getItem('dappstore-catalog-v3')
                || sessionStorage.getItem('dappstore-catalog-v2')
            if (raw) {
                const parsed = JSON.parse(raw)
                if (parsed?.ts && Date.now() - parsed.ts < 6 * 60 * 60 * 1000 && parsed.data) {
                    applyCatalog({ ...parsed, statusFilter: 'active' })
                    setLoading(false)
                    void fetchCatalog({ soft: true, status: 'active' })
                    return
                }
            }
        } catch {
            /* ignore */
        }
        void fetchCatalog({ status: 'active' })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter])

    // Load favorites from localStorage
    useEffect(() => {
        const saved = localStorage.getItem('dappstore-favorites')
        if (saved) {
            setFavorites(new Set(JSON.parse(saved)))
        }
    }, [])

    const onStatusChange = (next: StatusFilter) => {
        setStatusFilter(next)
        writeUrl({ status: next })
    }

    const selectCategory = (category: string | null) => {
        setSelectedCategory(category)
        setShowFavoritesOnly(false)
        writeUrl({ category, favorites: false })
    }

    const toggleFavoritesView = () => {
        const next = !showFavoritesOnly
        setShowFavoritesOnly(next)
        if (next) {
            setSelectedCategory(null)
            writeUrl({ favorites: true, category: null })
        } else {
            writeUrl({ favorites: false })
        }
    }

    const onSortChange = (next: SortOption) => {
        setSortBy(next)
        writeUrl({ sort: next })
    }

    const selectDeveloper = (name: string) => {
        setSelectedDeveloper(name)
        writeUrl({ developer: name })
    }

    const onSearchChange = (value: string) => {
        setSearchQuery(value)
        writeUrl({ q: value })
    }

    const hasActiveFilters =
        Boolean(searchQuery) ||
        Boolean(selectedCategory) ||
        Boolean(selectedDeveloper) ||
        showFavoritesOnly ||
        sortBy !== 'updated-desc' ||
        statusFilter !== 'active'

    const clearFilters = () => {
        setSearchQuery('')
        setSelectedCategory(null)
        setSelectedDeveloper('')
        setShowFavoritesOnly(false)
        setSortBy('updated-desc')
        const statusReset = statusFilter !== 'active'
        setStatusFilter('active')
        writeUrl({
            q: '',
            category: null,
            developer: '',
            sort: 'updated-desc',
            status: 'active',
            favorites: false,
        })
        // Status change triggers a refetch via the effect; writeUrl already set status=active
        void statusReset
    }

    const toggleFavorite = (packageName: string, e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        setFavorites(prev => {
            const next = new Set(prev)
            if (next.has(packageName)) {
                next.delete(packageName)
            } else {
                next.add(packageName)
            }
            localStorage.setItem('dappstore-favorites', JSON.stringify([...next]))
            return next
        })
    }

    const uniqueListedApps = useMemo(() => {
        const seen = new Set<string>()
        categories.forEach(cat => {
            cat.dApps.edges.forEach(edge => {
                seen.add(edge.node.androidPackage)
            })
        })
        return seen.size
    }, [categories])

    // Prefer the Turso/API catalog total for the current status filter; fall
    // back to unique packages actually present in the loaded category payload.
    const trackedCount = useMemo(() => {
        if (statusFilter === 'removed' && typeof removedCount === 'number') return removedCount
        if (statusFilter === 'active' && typeof activeCount === 'number') return activeCount
        if (statusFilter === 'all' && typeof activeCount === 'number' && typeof removedCount === 'number') {
            return activeCount + removedCount
        }
        return uniqueListedApps
    }, [statusFilter, activeCount, removedCount, uniqueListedApps])

    const trackedLabel =
        statusFilter === 'removed'
            ? 'Removed apps tracked on Seeker Tracker'
            : statusFilter === 'all'
              ? 'Apps tracked on Seeker Tracker'
              : 'Active apps tracked on Seeker Tracker'

    const sortApps = useCallback((apps: CatalogApp[], sort: SortOption): CatalogApp[] => {
        return [...apps].sort((a, b) => {
            switch (sort) {
                case 'updated-desc': {
                    return dateValue(b.lastRelease?.updatedOn) - dateValue(a.lastRelease?.updatedOn)
                }
                case 'newest': {
                    const seen = dateValue(b.firstSeenAt) - dateValue(a.firstSeenAt)
                    if (seen !== 0) return seen
                    return dateValue(b.lastRelease?.updatedOn) - dateValue(a.lastRelease?.updatedOn)
                }
                case 'rating-desc': {
                    const ratingA = a.rating?.rating ?? 0
                    const ratingB = b.rating?.rating ?? 0
                    if (ratingB !== ratingA) return ratingB - ratingA
                    const nameA = a.lastRelease?.displayName?.toLowerCase() ?? ''
                    const nameB = b.lastRelease?.displayName?.toLowerCase() ?? ''
                    return nameA.localeCompare(nameB)
                }
                case 'name-asc': {
                    const nameA = a.lastRelease?.displayName?.toLowerCase() ?? ''
                    const nameB = b.lastRelease?.displayName?.toLowerCase() ?? ''
                    return nameA.localeCompare(nameB)
                }
                default:
                    return 0
            }
        })
    }, [])

    const allApps = useMemo(() => {
        const seen = new Map<string, CatalogApp>()
        categories.forEach(cat => {
            cat.dApps.edges.forEach(edge => {
                const existing = seen.get(edge.node.androidPackage)
                if (existing) {
                    if (!existing.categories.includes(cat.category.name)) {
                        existing.categories.push(cat.category.name)
                    }
                } else {
                    seen.set(edge.node.androidPackage, {
                        ...edge.node,
                        categories: [cat.category.name],
                    })
                }
            })
        })
        return Array.from(seen.values())
    }, [categories])

    const developers = useMemo(() => {
        const map = new Map<string, DeveloperOption>()
        for (const app of allApps) {
            const name = publisherName(app)
            if (!name) continue
            const key = developerKey(name)
            const existing = map.get(key)
            if (existing) {
                existing.count += 1
            } else {
                map.set(key, { name, count: 1 })
            }
        }
        return Array.from(map.values()).sort((a, b) => {
            if (b.count !== a.count) return b.count - a.count
            return a.name.localeCompare(b.name)
        })
    }, [allApps])

    const visibleApps = useMemo(() => {
        let apps = allApps
        if (showFavoritesOnly) {
            apps = apps.filter(app => favorites.has(app.androidPackage))
        }
        if (selectedCategory) {
            apps = apps.filter(app => app.categories.includes(selectedCategory))
        }
        if (selectedDeveloper) {
            const key = developerKey(selectedDeveloper)
            apps = apps.filter(app => developerKey(publisherName(app)) === key)
        }
        if (searchQuery) {
            const query = searchQuery.toLowerCase()
            apps = apps.filter(app => {
                const name = app.lastRelease?.displayName?.toLowerCase() || ''
                const publisher = app.lastRelease?.publisherDetails?.name?.toLowerCase() || ''
                const subtitle = app.lastRelease?.subtitle?.toLowerCase() || ''
                const description = app.lastRelease?.description?.toLowerCase() || ''
                const blurb = app.lastRelease?.blurb?.toLowerCase() || ''
                const packageName = app.androidPackage.toLowerCase()
                const cats = app.categories.join(' ').toLowerCase()
                return (
                    name.includes(query) ||
                    publisher.includes(query) ||
                    subtitle.includes(query) ||
                    description.includes(query) ||
                    blurb.includes(query) ||
                    packageName.includes(query) ||
                    cats.includes(query)
                )
            })
        }
        return sortApps(apps, sortBy)
    }, [allApps, showFavoritesOnly, favorites, selectedCategory, selectedDeveloper, searchQuery, sortBy, sortApps])

    const renderStars = (rating: number) => {
        const fullStars = Math.floor(rating)
        const hasHalf = rating - fullStars >= 0.5
        const stars = []

        for (let i = 0; i < fullStars; i++) {
            stars.push(<span key={`full-${i}`} className={styles.star}>&#9733;</span>)
        }
        if (hasHalf) {
            stars.push(<span key="half" className={styles.starHalf}>&#9733;</span>)
        }
        for (let i = stars.length; i < 5; i++) {
            stars.push(<span key={`empty-${i}`} className={styles.starEmpty}>&#9733;</span>)
        }

        return stars
    }

    const formatShortDate = (dateString: string) => {
        const date = new Date(dateString)
        const now = new Date()
        const diffMs = now.getTime() - date.getTime()
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

        if (diffDays === 0) return 'Today'
        if (diffDays === 1) return 'Yesterday'
        if (diffDays < 7) return `${diffDays}d ago`
        if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
        if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`
        return `${Math.floor(diffDays / 365)}y ago`
    }

    const AppCard = ({ app }: { app: CatalogApp }) => {
        const release = app.lastRelease
        if (!release) return null
        const isFavorite = favorites.has(app.androidPackage)
        const isRemoved = app.status === 'removed'
        const href = `/dapps/${encodeURIComponent(app.androidPackage)}`
        const categoryLabel = selectedCategory && app.categories.includes(selectedCategory)
            ? selectedCategory
            : app.categories[0]
        const description = appDescription(app)

        return (
            <Link
                href={href}
                className={`${styles.appCard} ${isRemoved ? styles.appCardRemoved : ''}`}
            >
                <button
                    type="button"
                    className={`${styles.favoriteBtn} ${isFavorite ? styles.favorited : ''}`}
                    onClick={(e) => toggleFavorite(app.androidPackage, e)}
                    title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                >
                    {isFavorite ? '\u2605' : '\u2606'}
                </button>
                <div className={styles.appIcon}>
                    {release.icon?.uri ? (
                        <Image
                            src={release.icon.uri}
                            alt={release.displayName}
                            width={64}
                            height={64}
                            unoptimized
                        />
                    ) : (
                        <div className={styles.placeholderIcon}>
                            {release.displayName.charAt(0).toUpperCase()}
                        </div>
                    )}
                </div>
                <div className={styles.appInfo}>
                    <h3 className={styles.appName}>
                        {release.displayName}
                        {isRemoved && <span className={styles.removedBadge}>Removed</span>}
                    </h3>
                    {release.publisherDetails?.name?.trim() && (
                        <button
                            type="button"
                            className={styles.publisher}
                            onClick={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                selectDeveloper(release.publisherDetails!.name.trim())
                            }}
                            title={`Show apps by ${release.publisherDetails.name.trim()}`}
                        >
                            {release.publisherDetails.name.trim()}
                        </button>
                    )}
                    {categoryLabel && (
                        <span className={styles.appCategory}>{categoryLabel}</span>
                    )}
                    {description && (
                        <span className={styles.subtitle}>{description}</span>
                    )}
                    <div className={styles.appMeta}>
                        {app.rating?.rating ? (
                            <div className={styles.rating}>
                                {renderStars(app.rating.rating)}
                                <span className={styles.ratingValue}>{app.rating.rating.toFixed(1)}</span>
                            </div>
                        ) : null}
                        {release.updatedOn && (
                            <span className={styles.updatedBadge}>{formatShortDate(release.updatedOn)}</span>
                        )}
                        {formatBytes(releaseApkSize(release)) && (
                            <span className={styles.sizeBadge} title="APK download size">{formatBytes(releaseApkSize(release))}</span>
                        )}
                    </div>
                </div>
            </Link>
        )
    }

    const emptyTitle = showFavoritesOnly && !searchQuery && !selectedDeveloper
        ? 'No favorites yet'
        : searchQuery
            ? `No apps match “${searchQuery}”`
            : selectedDeveloper
                ? `No apps by ${selectedDeveloper}`
                : selectedCategory
                    ? `No apps in ${selectedCategory}`
                    : 'No apps to show'

    const emptyHint = showFavoritesOnly && !searchQuery
        ? 'Tap the star on any app to save it here.'
        : hasActiveFilters
            ? 'Try a different search, category, or developer, or clear the filters.'
            : 'The catalog may still be loading. Try again in a moment.'

    if (error && !categories.length) {
        return (
            <div className={styles.main}>
                <Backbutton />
                <div className={styles.error}>
                    <span className={styles.errorIcon}>!</span>
                    <span>{error}</span>
                    <button onClick={() => void fetchCatalog()} className={styles.retryBtn}>Retry</button>
                </div>
            </div>
        )
    }

    return (
        <div className={styles.main}>
            <Backbutton />

            <div className={styles.header}>
                <h1 className={styles.title}>Seeker dApp Store</h1>
                <p className={styles.description}>
                    The Solana dApp Store has {SOLANA_DAPP_STORE_OFFICIAL_APP_COUNT_FORMATTED} apps ({SOLANA_DAPP_STORE_OFFICIAL_CITATION}).
                    The figure on the right is Seeker Tracker&apos;s indexed catalog, a subset of the official store.
                </p>
                <div className={styles.headerActions}>
                    <a href="/dapps/manage" className={styles.maintainBtn}>
                        Maintain your listing
                    </a>
                    <span className={styles.maintainSub}>
                        Publishers: claim with your store support email
                    </span>
                </div>
                <div className={styles.countRow}>
                    <div className={styles.totalCount}>
                        <span className={styles.totalNumber}>
                            {SOLANA_DAPP_STORE_OFFICIAL_APP_COUNT_FORMATTED}
                        </span>
                        <span className={styles.totalLabel}>Apps on the Solana dApp Store</span>
                        <span className={styles.totalSource}>{SOLANA_DAPP_STORE_OFFICIAL_CITATION}</span>
                    </div>
                    <div className={styles.totalCount}>
                        <span className={styles.totalNumber}>
                            {loading && !trackedCount ? '—' : trackedCount.toLocaleString()}
                        </span>
                        <span className={styles.totalLabel}>{trackedLabel}</span>
                    </div>
                </div>
            </div>

            <RekeesAd />

            {loading && categories.length === 0 ? (
                <div className={styles.skeletonGrid} aria-busy="true" aria-label="Loading apps">
                    {Array.from({ length: 12 }).map((_, i) => (
                        <div key={i} className={styles.skeletonCard}>
                            <div className={styles.skeletonIcon} />
                            <div className={styles.skeletonLines}>
                                <div className={styles.skeletonLine} />
                                <div className={`${styles.skeletonLine} ${styles.skeletonLineShort}`} />
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
            <>
            <div className={styles.toolbar}>
                <div className={styles.searchAndSort}>
                    <form
                        className={styles.searchBar}
                        role="search"
                        onSubmit={(e) => e.preventDefault()}
                    >
                        <label htmlFor="dapp-search" className={styles.srOnly}>Search apps</label>
                        <input
                            id="dapp-search"
                            type="search"
                            placeholder={mobileSearch ? "Search apps" : "Search by name, publisher, or package"}
                            value={searchQuery}
                            onChange={(e) => onSearchChange(e.target.value)}
                            className={styles.searchInput}
                            aria-label="Search apps"
                            {...SEARCH_ATTRS}
                        />
                    </form>
                    <div className={styles.toolbarControls}>
                        <div className={styles.statusToggle} role="group" aria-label="App status">
                            {([
                                ['active', 'Active', activeCount],
                                ['removed', 'Removed', removedCount],
                                ['all', 'All', (activeCount != null && removedCount != null) ? activeCount + removedCount : null],
                            ] as const).map(([value, label, count]) => (
                                <button
                                    key={value}
                                    type="button"
                                    className={`${styles.statusBtn} ${statusFilter === value ? styles.statusBtnActive : ''}`}
                                    onClick={() => onStatusChange(value)}
                                    aria-pressed={statusFilter === value}
                                >
                                    {label}
                                    {count != null ? ` (${count.toLocaleString()})` : ''}
                                </button>
                            ))}
                        </div>
                        <div className={styles.sortControl}>
                            <label className={styles.sortLabel} htmlFor="dapp-sort">Sort</label>
                            <select
                                id="dapp-sort"
                                value={sortBy}
                                onChange={(e) => onSortChange(e.target.value as SortOption)}
                                className={styles.sortSelect}
                                aria-label="Sort apps"
                            >
                                {SORT_OPTIONS.map(option => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <DeveloperFilter
                            developers={developers}
                            selected={selectedDeveloper}
                            onSelect={selectDeveloper}
                        />
                    </div>
                </div>

                <div className={styles.categoryFilter} role="tablist" aria-label="Categories">
                    <button
                        type="button"
                        className={`${styles.categoryBtn} ${!selectedCategory && !showFavoritesOnly ? styles.active : ''}`}
                        onClick={() => selectCategory(null)}
                    >
                        All ({uniqueListedApps.toLocaleString()})
                    </button>
                    <button
                        type="button"
                        className={`${styles.categoryBtn} ${styles.favoritesBtn} ${showFavoritesOnly ? styles.active : ''}`}
                        onClick={toggleFavoritesView}
                    >
                        {'\u2605'} Favorites ({favorites.size})
                    </button>
                    {categories.map(cat => (
                        <button
                            key={cat.category.id}
                            type="button"
                            className={`${styles.categoryBtn} ${selectedCategory === cat.category.name ? styles.active : ''}`}
                            onClick={() => selectCategory(cat.category.name)}
                        >
                            {cat.category.name} ({cat.dApps.edges.length})
                        </button>
                    ))}
                </div>

                <div className={styles.toolbarMeta}>
                    <p className={styles.resultCount} aria-live="polite">
                        Showing {visibleApps.length.toLocaleString()} of {trackedCount.toLocaleString()}
                        {selectedCategory ? ` in ${selectedCategory}` : ''}
                        {selectedDeveloper ? ` by ${selectedDeveloper}` : ''}
                        {showFavoritesOnly ? ' favorites' : ''}
                        {searchQuery ? ` for “${searchQuery}”` : ''}
                    </p>
                    {hasActiveFilters && (
                        <button type="button" className={styles.clearFilters} onClick={clearFilters}>
                            Clear filters
                        </button>
                    )}
                </div>
            </div>

            <div className={styles.searchResults}>
                {visibleApps.length > 0 ? (
                    <div className={styles.appGrid}>
                        {visibleApps.map(app => (
                            <AppCard key={app.androidPackage} app={app} />
                        ))}
                    </div>
                ) : (
                    <div className={styles.emptyState}>
                        <p className={styles.emptyTitle}>{emptyTitle}</p>
                        <p className={styles.emptyHint}>{emptyHint}</p>
                        {hasActiveFilters && (
                            <button type="button" className={styles.clearFilters} onClick={clearFilters}>
                                Clear filters
                            </button>
                        )}
                    </div>
                )}
            </div>
            </>
            )}

        </div>
    )
}

const Apps = () => {
    return (
        <Suspense fallback={
            <div className={styles.main}>
                <Backbutton />
                <div className={styles.header}>
                    <p className={styles.title}>Seeker dApp Store</p>
                    <p className={styles.description}>Apps for Solana Seeker</p>
                </div>
                <RekeesAd />
                <div className={styles.skeletonGrid} aria-busy="true">
                    {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className={styles.skeletonCard}>
                            <div className={styles.skeletonIcon} />
                            <div className={styles.skeletonLines}>
                                <div className={styles.skeletonLine} />
                                <div className={`${styles.skeletonLine} ${styles.skeletonLineShort}`} />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        }>
            <AppsContent />
        </Suspense>
    )
}

export default Apps
