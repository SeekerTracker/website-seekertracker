/**
 * Solana dApp Store GraphQL — one URL, one system context, one field list.
 * Catalog sync, /api/dappstore, and package detail must import from here.
 * Adding a field in only one query is how installFile/files drifted in #108.
 */

export const DAPPSTORE_GRAPHQL_URL = "https://dappstore.solanamobile.com/graphql";

export const DAPPSTORE_SYSTEM_CONTEXT =
  `{locale: "en-US", platformSdk: 34, pixelDensity: 480, model: "SEEKER"}`;

/** Size fields every catalog/detail release query must request. */
export const DAPP_APK_SIZE_FIELDS = `
        installFile { uri size }
        files { uri size purpose }`;

/** List/catalog fields — skip long description (fetched per-app if needed). */
export const DAPP_CATALOG_APP_FIELDS = `
    androidPackage
    rating {
        rating
        reviewsByRating
    }
    lastRelease(systemContext: ${DAPPSTORE_SYSTEM_CONTEXT}) {
        displayName
        subtitle
        description
        updatedOn
        newInVersion
        privacyPolicyUrl
        icon { uri }
        publisherDetails { name website supportEmail }
        androidDetails { version versionCode minSdk }
        ${DAPP_APK_SIZE_FIELDS}
    }
`;

/** Package-detail release fields, including media the catalog query omits. */
export const DAPP_DETAIL_RELEASE_FIELDS = `
        displayName
        subtitle
        description
        updatedOn
        newInVersion
        privacyPolicyUrl
        icon { uri }
        banner { uri }
        featureGraphic { uri }
        screenshots { uri }
        publisherDetails { name website supportEmail }
        androidDetails { version versionCode minSdk }
        ${DAPP_APK_SIZE_FIELDS}`;
