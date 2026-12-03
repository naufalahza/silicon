import { existsSync } from 'node:fs'
import { FusesPlugin } from '@electron-forge/plugin-fuses'
import { FuseV1Options, FuseVersion } from '@electron/fuses'

const macIconPath = './resources/icon.icns'
const winIconPath = './resources/icon.ico'
const linuxIconPath = './resources/icon.png'

const resolvedPackagerIcon =
  process.platform === 'win32'
    ? winIconPath
    : process.platform === 'darwin' && existsSync(macIconPath)
      ? macIconPath
      : undefined

export default {
  packagerConfig: {
    name: 'Silicon',
    executableName: process.platform === 'linux' ? 'silicon' : 'Silicon',
    appBundleId: 'com.silicon.app',
    appCategoryType: 'public.app-category.education',
    ...(resolvedPackagerIcon ? { icon: resolvedPackagerIcon } : {}),
    asar: {
      unpack: '**/node_modules/font-list/**'
    },
    extraResource: [
      './resources/icon.ico',
      './resources/icon.png',
      './resources/silicon.svg'
    ],
    ignore: [
      /^\/\.agents($|\/)/,
      /^\/\.rules($|\/)/,
      /^\/\.vscode($|\/)/,
      /^\/\.idea($|\/)/,
      /^\/node_modules\/\./,
      /^\/notebook-app($|\/)/,
      /^\/out($|\/)/,
      /^\/resources($|\/)/,
      /^\/scripts($|\/)/,
      /^\/src($|\/)/,
      /^\/tests($|\/)/,
      /^\/(AGENTS|README)\.md$/,
      /^\/\.gitignore$/,
      /^\/(electron\.vite|svelte)\.config\.(m?js|cjs|ts)$/,
      /^\/forge\.config\.(m?js|cjs|ts)$/,
      /^\/(postcss|tailwind)\.config\.(m?js|cjs|ts)$/,
      /^\/.*\.log$/
    ]
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'silicon',
        title: 'Silicon',
        authors: 'Silicon Team',
        description: 'Silicon — Aplikasi Pembelajaran Software Engineering Terintegrasi AI',
        setupIcon: winIconPath,
        noMsi: true
      }
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin', 'win32', 'linux']
    },
    {
      name: '@electron-forge/maker-deb',
      config: {
        options: {
          name: 'silicon',
          productName: 'Silicon',
          bin: 'silicon',
          maintainer: 'Silicon Team',
          icon: linuxIconPath,
          categories: ['Development', 'Education'],
          section: 'education',
          genericName: 'SE Learning Environment'
        }
      }
    },
    {
      name: '@electron-forge/maker-rpm',
      config: {
        options: {
          name: 'silicon',
          productName: 'Silicon',
          bin: 'silicon',
          license: 'MIT',
          icon: linuxIconPath,
          categories: ['Development', 'Education'],
          genericName: 'SE Learning Environment'
        }
      }
    }
  ],
  plugins: [
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true
    })
  ]
}
