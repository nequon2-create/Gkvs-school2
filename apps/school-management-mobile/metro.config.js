const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

// Find the project root
const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch the local project folder and the monorepo root node_modules
config.watchFolders = [
    projectRoot,
    path.resolve(monorepoRoot, 'node_modules')
];

// Resolve modules from the local project first, then monorepo root
config.resolver.nodeModulesPaths = [
    path.resolve(projectRoot, 'node_modules'),
    path.resolve(monorepoRoot, 'node_modules'),
];

// Force hoisted workspace deps (e.g. react-native-web) to resolve mobile's single React 19 + ReactDOM 19 instance
const PINNED_REACT_PACKAGES = ['react', 'react-dom', 'scheduler'];

config.resolver.resolveRequest = (context, moduleName, platform) => {
    const isPinned = PINNED_REACT_PACKAGES.some(
        (pkg) => moduleName === pkg || moduleName.startsWith(`${pkg}/`)
    );

    if (isPinned) {
        return context.resolveRequest(
            {
                ...context,
                originModulePath: path.join(projectRoot, 'package.json'),
            },
            moduleName,
            platform
        );
    }

    return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
