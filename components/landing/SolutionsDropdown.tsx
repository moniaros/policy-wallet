"use client"

import Link from "next/link"
import { ArrowRight, ChevronDown } from "lucide-react"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { PRODUCT_NAV_LABELS } from "@/lib/nav/public-nav"
import { productCategories } from "@/lib/product/catalog"
import { localizeHref, type MarketingLocale } from "@/lib/seo/locale-links"
import styles from "@/components/public/header.module.css"

type DisclosureProps = {
    label: ReactNode
    name?: string
    variant: "products" | "language" | "mobile"
    active?: boolean
    children: ReactNode
}

// Ordinary navigation links with native Tab order, shared by both desktop
// popovers and the expandable list of policy types in the mobile dialog.
export function NavDisclosure({ label, name, variant, active, children }: DisclosureProps) {
    const [isOpen, setIsOpen] = useState(false)
    const menuId = useId()
    const containerRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const mobile = variant === "mobile"

    const close = (returnFocus = false) => {
        setIsOpen(false)
        if (returnFocus) triggerRef.current?.focus()
    }

    useEffect(() => {
        if (!isOpen || mobile) return
        const outside = (event: PointerEvent) => {
            if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false)
        }
        // A hidden desktop control must not reopen when the viewport widens.
        const observer = new ResizeObserver(() => {
            if (!triggerRef.current?.getClientRects().length) setIsOpen(false)
        })
        if (triggerRef.current) observer.observe(triggerRef.current)
        document.addEventListener("pointerdown", outside)
        return () => {
            observer.disconnect()
            document.removeEventListener("pointerdown", outside)
        }
    }, [isOpen, mobile])

    return (
        <div
            ref={containerRef}
            className={styles[variant]}
            onBlur={event => {
                const next = event.relatedTarget as Node | null
                if (!mobile && next && !containerRef.current?.contains(next)) close()
            }}
            onKeyDown={event => {
                if (isOpen && event.key === "Escape") {
                    event.preventDefault()
                    close(true)
                }
            }}
        >
            <button type="button" ref={triggerRef} aria-label={name}
                className={styles.disclosure} data-active={active || undefined}
                aria-expanded={isOpen} aria-controls={isOpen ? menuId : undefined}
                onClick={() => setIsOpen(value => !value)}
                onKeyDown={event => {
                    if (event.key === "ArrowDown") {
                        event.preventDefault()
                        setIsOpen(true)
                        requestAnimationFrame(() => panelRef.current?.querySelector("a")?.focus())
                    }
                }}>
                {label}
                <ChevronDown size={16} aria-hidden />
            </button>
            {isOpen && (
                <div id={menuId} ref={panelRef} className={styles.panel}
                    onClick={event => {
                        if (event.target instanceof Element && event.target.closest("a")) close()
                    }}>
                    {children}
                </div>
            )}
        </div>
    )
}

interface ProductsProps {
    language: MarketingLocale
    label: string
    currentPath: string
    onNavigate?: () => void
}

export function SolutionsDropdown({ language, label, currentPath, onNavigate }: ProductsProps) {
    const isGreek = language === "el"
    const active = currentPath === "/product" || currentPath.startsWith("/product/")
    return (
        <NavDisclosure variant={onNavigate ? "mobile" : "products"} label={label} active={active}>
            <div className={styles.overview}>
                <span>{PRODUCT_NAV_LABELS.types[language]}</span>
                <Link href={localizeHref("/product", language)} onClick={onNavigate}
                    aria-current={currentPath === "/product" ? "page" : undefined}>
                    {PRODUCT_NAV_LABELS.overview[language]}
                    <ArrowRight size={18} aria-hidden />
                </Link>
            </div>
            <div className={styles.categories}>
                {productCategories.map(category => (
                    <Link key={category.id} href={localizeHref(category.href, language)}
                        aria-current={currentPath === category.href ? "page" : undefined}
                        onClick={onNavigate}>
                        <category.icon size={18} strokeWidth={1.75} aria-hidden />
                        {isGreek ? category.labelEl : category.labelEn}
                    </Link>
                ))}
            </div>
        </NavDisclosure>
    )
}
