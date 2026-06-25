// modules/state.js

export const AppState = {
    currentUser: null,
    currentFile: null,
    lastSessionId: null,
    currentResults: [],
    currentFilter: 'all',
    currentProjectId: null,
    currentProject: null,
    allProjects: [],
    filteredProjects: [],
    currentTab: 'projects',
    projectSessions: [],
    ks2Files: [], 
    estimateFiles: [],
    currentViewSessionId: null,
    allMultiplePositions: [],
    multipleFilesInfo: [],
    currentProjectFilter: 'all',
    projectsLoaded: false,
      projectsLimit: 16,
    projectsCurrentPage: 1,
     activeFileIndex: 0, 
    projectsTotalPages: 0,
    projectsTotalCount: 0,
    currentCheckMode: 'universal',
    detailedPositionsData: null
};

export function updateState(key, value) {
    if (AppState.hasOwnProperty(key)) {
        AppState[key] = value;
    }
}

export function getState(key) {
    return AppState[key];
}

export function resetState() {
    AppState.currentFile = null;
    AppState.lastSessionId = null;
    AppState.currentResults = [];
    AppState.currentFilter = 'all';
    AppState.currentViewSessionId = null;
    AppState.detailedPositionsData = null;
}