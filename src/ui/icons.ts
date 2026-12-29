// src/ui/icons.ts — iconos de trazo propios, compartidos por el juego y /dev.

const PATHS = {
    play:     '<path d="M8 5.5v13l10.5-6.5z"/>',
    plus:     '<path d="M12 5v14M5 12h14"/>',
    lock:     '<rect x="5.5" y="11" width="13" height="8.5" rx="1.5"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2"/>',
    folder:   '<path d="M3.5 18.5v-12h6l2 2.5h9v9.5z"/>',
    save:     '<path d="M12 4v10M8 10.5l4 4 4-4M4.5 16v3.5h15V16"/>',
    image:    '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 3.5 2.5L16 12l4.5 4"/>',
    frame:    '<rect x="3.5" y="3.5" width="17" height="17" rx="1.5"/><rect x="7.5" y="7.5" width="9" height="9"/><path d="M3.5 3.5l4 4M20.5 3.5l-4 4M3.5 20.5l4-4M20.5 20.5l-4-4"/>',
    gear:     '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    book:     '<path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5zM12 6.5v13"/>',
    auto:     '<path d="M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4"/>',
    skip:     '<path d="M5 6v12l7-6zM13 6v12l7-6z"/>',
    pause:    '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    home:     '<path d="M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10.5 19v-5h3v5"/>',
    back:     '<path d="M10 6l-6 6 6 6M4.5 12H20"/>',
    close:    '<path d="M6 6l12 12M18 6 6 18"/>',
    trash:    '<path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7"/>',
    prev:     '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    next:     '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
    up:       '<path d="M5.5 14.5 12 8l6.5 6.5"/>',
    down:     '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
    puzzle:   '<path d="M4.5 8.5h4a2.3 2.3 0 1 1 4.4 0h4v4a2.3 2.3 0 1 1 0 4.4v3.1H4.5z"/>',
    people:   '<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.4-3.5 2.6-5 5.5-5s5.1 1.5 5.5 5M15 6.5a3 3 0 0 1 0 5M17 14.5c2 .6 3.2 2 3.5 4.5"/>',
    tapestry: '<path d="M3.5 4.5h17M5.5 4.5v13l2-1.5 2.2 1.5 2.3-1.5 2.3 1.5 2.2-1.5 2 1.5v-13M12 7.5l3 3-3 3-3-3z"/>',
    flag:     '<path d="M6 20.5V4M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0"/>',
    branch:   '<circle cx="6" cy="12" r="2.3"/><circle cx="18" cy="6" r="2.3"/><circle cx="18" cy="18" r="2.3"/><path d="M8.3 12c4.5 0 3-6 7.4-6M8.3 12c4.5 0 3 6 7.4 6"/>',
    title:    '<path d="M5.5 8V5.5h13V8M12 5.5v13M9 18.5h6"/>',
    pen:      '<path d="M4.5 19.5l1-4L16 5l3 3L8.5 18.5z"/>',
    style:    '<path d="M5 17.5 10 5h1.5l5 12.5M6.8 13.2h7.9M4 20.5h16"/>',
    choice:   '<path d="M12 21v-7M12 14 5.5 6M12 14l6.5-8M5 10.5V5.5h5M19 10.5V5.5h-5"/>',
    bug:      '<rect x="8" y="8" width="8" height="11" rx="4"/><path d="M9.5 8a2.5 2.5 0 0 1 5 0M4.5 9.5 8 11M19.5 9.5 16 11M4 14.5h4M16 14.5h4M5 19.5l3-2M19 19.5l-3-2"/>',
    copy:     '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5h-9a2 2 0 0 0-2 2v8"/>',
    window:   '<path d="M13 4.5h6.5V11M19 5l-8 8M10 5.5H5v13.5h13.5V14"/>',
    expand:   '<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>',
    key:      '<circle cx="8" cy="8" r="4"/><path d="M11 11l8.5 8.5M16 16l2.5-2.5M13.5 13.5l2-2"/>',
    bag:      '<path d="M5 9h14l1 10.5H4zM8.5 9V7.5a3.5 3.5 0 0 1 7 0V9"/>',
    star:     '<path d="M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>',
    palette:  '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.8 0 1.6-1.6 1-2.6-.7-1.3.2-2.4 1.6-2.4H17a3.5 3.5 0 0 0 3.5-3.5c0-4.7-3.8-8.5-8.5-8.5z"/><circle cx="8" cy="10.5" r=".9"/><circle cx="12" cy="7.8" r=".9"/><circle cx="16" cy="10.5" r=".9"/>',
    globe:    '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>',
    mic:      '<rect x="9" y="4" width="6" height="10" rx="3"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3"/>',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName): string {
    return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;
}
