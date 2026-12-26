// The words of the customer guide (/guide). Screenshots are in public/guide, and the place of every numbered mark on them is
// in lib/guideMarks.json. Both are made by scripts/guide/capture.mjs: the first note of a shot belongs to its first mark, and so on.
export type Note = { t: string; d: string }; // t = what the number points at, d = the comment
export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'head'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'flow'; items: Note[] } // the whole job as a row of stages
  | { kind: 'checks'; items: string[] } // a list to tick off
  | { kind: 'list'; items: string[] }
  | { kind: 'shot'; id: string; caption: string; notes: Note[]; side?: boolean; tall?: number } // side = a tall, narrow picture with its comments beside it; tall = most height on paper, in mm
  | { kind: 'important' | 'tip'; title: string; text: string }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'faq'; items: { q: string; a: string }[] };
export type Section = { id: string; title: string; lead: string; parts: Part[] };

// Shown on the cover. Raise the edition when the guide is published again with changes.
export const EDITION = { number: 'Edition 1.3', date: 'December 2026' };

// The chapters, and the sections in each, in reading order.
export const CHAPTERS: { title: string; ids: string[] }[] = [
  { title: 'Getting started', ids: ['start', 'signin', 'company', 'dashboard'] },
  { title: 'Designing the plant', ids: ['create', 'editor', 'sheds', 'several', 'keepout', 'panels', 'extras', 'phone', 'saving'] },
  { title: 'Checking the result', ids: ['sun', 'generation', 'view', 'ar'] },
  { title: 'Reports and sharing', ids: ['check', 'report', 'sld', 'share'] },
  { title: 'Reference', ids: ['settings', 'accuracy', 'privacy', 'keys', 'glossary', 'faq'] },
];

// **words** are shown in bold: they are always the exact words on the screen.
export const SECTIONS: Section[] = [
  {
    id: 'start', title: 'Quick start', lead: 'From an empty screen to a finished report. Each step is explained in full later in this guide.',
    parts: [
      { kind: 'flow', items: [
        { t: 'Project', d: 'Find the site or type the shed sizes' }, { t: 'Sheds', d: 'Draw every roof' }, { t: 'Panels', d: 'Add sets, obstructions, walkways' },
        { t: 'Generation', d: 'Calculate the yearly units' }, { t: 'Report', d: 'Download the PDF or share a link' },
      ] },
      { kind: 'steps', items: [
        'Sign in, choose your own password, and enter your company name and logo.',
        'Press **+ Create new project**. Find the site on the map, or type the shed dimensions.',
        'Open the design in the editor and press **Draw shed**. Add every shed on the site.',
        'Select a shed, press **Add panel set**, and enter rows, columns and gaps.',
        'Add skylights, exhaust fans, other obstructions and walkways.',
        'Press **Calculate generation**.',
        'Open the **Report** and press **Download PDF**, or press **Share** to send a link.',
      ] },
      { kind: 'tip', title: 'What you need', text: 'A computer, tablet or phone with a current version of Chrome, Edge, Firefox or Safari. This guide shows the screens of a computer. What is different on a phone is under **On a phone or tablet**.' },
    ],
  },
  {
    id: 'signin', title: 'Signing in', lead: 'Every company has its own login. Your projects are visible only to that login.',
    parts: [
      { kind: 'shot', id: 'signin', tall: 76, caption: 'The sign-in page', notes: [
        { t: 'Email or login ID', d: 'The login you were given.' },
        { t: 'Password', d: 'Capital and small letters matter.' },
        { t: 'Sign in', d: 'You stay signed in on this computer for 14 days, or until you sign out.' },
      ] },
      { kind: 'head', text: 'The first time you sign in' },
      { kind: 'text', text: 'You are given a login and a first password. The first password works only until you replace it, and nothing else opens before that.' },
      { kind: 'shot', id: 'password', tall: 54, caption: 'Choosing your own password', notes: [
        { t: 'New password', d: 'At least 10 characters, with letters and numbers.' },
        { t: 'New password again', d: 'Type the same password once more.' },
        { t: 'Save and continue', d: 'Your company details come next.' },
      ] },
      { kind: 'important', title: 'Eight wrong passwords pause the account', text: 'After eight wrong attempts in a row, signing in is paused for 15 minutes. **Sign out**, at the bottom of the menu, signs you out on every device at once. Use it on a shared computer.' },
    ],
  },
  {
    id: 'company', title: 'Your company details and logo', lead: 'You are asked for these the first time you sign in, right after choosing your password. They appear on your dashboard and on every report you make.',
    parts: [
      { kind: 'shot', id: 'setup', caption: 'Company details on first sign-in', notes: [
        { t: 'Company name', d: 'Printed on the cover and at the foot of every report page.' },
        { t: 'Company logo', d: 'Click to choose a picture, or drop it here. PNG, JPG, WebP or SVG, under 500 KB. A wide logo on a white or clear background looks best.' },
        { t: 'Phone, email and address', d: 'Printed on the report, so your customer can reach you.' },
        { t: 'Save and continue', d: 'Everything can be changed later in **Settings**.' },
        { t: 'Do this later', d: 'Skips the question. Add the details in **Settings** before you send your first report.' },
      ] },
      { kind: 'important', title: 'Set the logo before you send reports', text: 'A report that was already saved or shared keeps the logo and details it was made with. If you change them, make the report again and send the new link.' },
    ],
  },
  {
    id: 'dashboard', title: 'The dashboard', lead: 'The first page after you sign in.',
    parts: [
      { kind: 'shot', id: 'dashboard', caption: 'The dashboard', notes: [
        { t: 'Your company', d: 'Your own logo, name and contact details.' },
        { t: 'Menu', d: '**Dashboard**, **Projects**, **Settings** and this **User guide** are always here.' },
        { t: 'Create new project', d: 'Starts a new site.' },
        { t: 'Totals', d: 'The number of projects and designs, and how many are commercial or residential.' },
        { t: 'Recent projects', d: 'The newest six. Click a row to open it.' },
      ] },
      { kind: 'text', text: '**Projects** lists everything. Type in the search box to find a project by its name, client, address or number.' },
      { kind: 'important', title: 'Deleting is permanent', text: 'The bin next to a project removes it with all its designs, saved reports and shared links. It cannot be undone.' },
    ],
  },
  {
    id: 'create', title: 'Creating a project', lead: 'A project is one site. You can start from the map, or from shed dimensions when you do not need a satellite picture.',
    parts: [
      { kind: 'head', text: 'Starting from the map' },
      { kind: 'shot', id: 'create-map', caption: 'New project: Find on the map', notes: [
        { t: 'Two ways to start', d: 'Choose **Find on the map** or **Shed dimensions (no map)**.' },
        { t: 'Location', d: 'Paste a Google Maps link, paste coordinates such as 28.36257, 76.92095, or type a place name. Then press **Find**.' },
        { t: 'Use my live location', d: 'For when you stand at the site. Allow the browser to use your location, and the pin goes to where you are.' },
        { t: 'Project details', d: 'The project name and client name are required. The display address is the one printed in the report.' },
        { t: 'Map', d: 'It opens after **Find** or your live location. Drag the pin, or click the map, until the pin is exactly on the roof. After a search for a town it starts further out: click your site to come closer.' },
        { t: 'Create project', d: 'Opens the project page. Press **Add new design** or the pencil to start drawing.' },
      ] },
      { kind: 'important', title: 'Put the pin on the roof', text: 'The location cannot be changed after the project is made, because the layout is tied to it. Links shared from a phone often hold only a place name. In that case press and hold on the roof in Google Maps, copy the coordinates and paste those.' },
      { kind: 'head', text: 'Starting from shed dimensions' },
      { kind: 'shot', id: 'create-shed', caption: 'New project: Shed dimensions (no map)', notes: [
        { t: 'Nearest town', d: 'Optional, but enter it. Sun and weather come from here. Without it, central India is used and the figures are only approximate.' },
        { t: 'Sheds', d: 'Press **+ Add shed** for every further shed. It copies the last one, so you change only what is different.' },
        { t: 'Plan', d: 'Shows all sheds to scale. Click one to edit it.' },
        { t: 'Size', d: 'Length, width, roof height, tilt and edge margin of the shed you are editing.' },
        { t: 'Arrangement', d: 'The gap between the sheds, and **Sheds in each row**. Leave that empty to put them all in one row.' },
      ] },
      { kind: 'text', text: 'The project opens straight in the editor with all sheds in place on plain ground with a 5 m grid.' },
      { kind: 'head', text: 'The project page' },
      { kind: 'shot', id: 'project', caption: 'A project with its designs and reports', notes: [
        { t: 'Edit', d: 'Changes the project name, client, contact details and display address.' },
        { t: 'Design', d: 'Click the picture for the design summary. One project can hold several designs, for example two options for the same roof.' },
        { t: 'Design buttons', d: 'Share the 3D model, edit, duplicate or delete.' },
        { t: 'Add new design', d: 'Starts an empty layout on the same site.' },
        { t: 'Reports', d: 'Every report you downloaded or shared, ready to open or share again.' },
      ] },
      { kind: 'tip', title: 'Comparing two options', text: 'Duplicate a design, change the copy, and calculate both. The original stays as it was.' },
    ],
  },
  {
    id: 'editor', title: 'The editor at a glance', lead: 'All layout work happens here. The tools on the left are in the order you will normally use them.',
    parts: [
      { kind: 'shot', id: 'editor', caption: 'The editor in 2D plan', notes: [
        { t: 'Tools', d: '**1 · Roof**, **2 · Panels**, **3 · Extras**, then the tools for selecting and for the view.' },
        { t: 'Undo, Redo and saving', d: 'Your work saves by itself. This shows whether the last change is saved.' },
        { t: '2D plan or 3D', d: 'Use 2D plan to draw and place. Use 3D to check heights and tilt.' },
        { t: '3D view and Report', d: 'Save your work and open those pages.' },
        { t: 'Layout', d: 'Drag empty ground to pan, and scroll to zoom. In 3D, drag to rotate and right-drag to pan.' },
        { t: 'Details', d: 'Shows the item you selected. With nothing selected, it shows the totals, the inverter and the generation.' },
        { t: 'Hint', d: 'Always tells you what to do next.' },
      ] },
      { kind: 'tip', title: 'Lost the layout?', text: 'Press **Fit to layout** to bring everything back into view.' },
      { kind: 'head', text: 'Inverter and defaults' },
      { kind: 'text', text: 'With nothing selected, enter the inverter model, its size and the quantity. **Suggest quantity for DC:AC ≈ 1.25** works out the number for you. A warning appears when the DC:AC ratio is below 0.9 or above 1.5. Under **Defaults for new panels**, choose the module and mounting structure that new panel sets start with.' },
    ],
  },
  {
    id: 'sheds', title: 'Drawing a shed', lead: 'A shed is the outline of one roof. Panels are placed on sheds, so draw these first.',
    parts: [
      { kind: 'shot', id: 'draw', tall: 76, caption: 'The three ways to add a shed', notes: [
        { t: 'Draw shed', d: 'Opens the three ways to add a shed.' },
        { t: 'Rectangle', d: 'Three clicks: two corners along one edge, then the far side.' },
        { t: 'Corner by corner', d: 'For any other shape. Click every corner, then click the first one again or press Enter.' },
        { t: 'By dimensions', d: 'Type length, width, rotation and height in metres.' },
      ] },
      { kind: 'shot', id: 'measure', tall: 70, caption: 'Drawing a rectangle over a roof', notes: [
        { t: 'Outline', d: 'Follows the pointer until you click the far side of the roof.' },
        { t: 'Live measurement', d: 'Shows the length of each side and the area while you draw.' },
      ] },
      { kind: 'tip', title: 'Drawing accurately', text: 'Zoom in before you click. **Backspace** takes back the last corner and **Esc** cancels. You can drag the orange corner dots later.' },
      { kind: 'shot', id: 'shed', side: true, caption: 'Details of a selected shed', notes: [
        { t: 'Name', d: 'Give each shed the name used on site. It appears in the report.' },
        { t: 'Roof height and tilt', d: 'Height is measured at the lowest edge. Tilt 0 is a flat roof.' },
        { t: 'Roof shape', d: '**Two slopes** gives the shed a ridge line. See below.' },
        { t: 'Edge margin', d: 'The strip along every edge that stays free of panels.' },
        { t: 'Size and position', d: 'For a rectangle, type the exact length and width. **Rotation** turns the shed clockwise, with everything on it.' },
        { t: 'Make copies', d: 'Repeats the shed. See the next section.' },
        { t: 'Panel sets', d: 'Lists the sets on this shed, and adds a new one.' },
      ] },
      { kind: 'head', text: 'A roof with two slopes' },
      { kind: 'text', text: 'Draw the whole shed as one outline, select it and press **Two slopes** under **Roof shape**. A dashed line shows the ridge. Both sides slope down from it with the same tilt, and the panels are divided over the two sides.' },
      { kind: 'list', items: [
        'If you clicked **six corners**, with one at each end of the ridge, the ridge is taken from those two corners.',
        'If the shed has **four corners**, the ridge runs through the middle, along the longer side. **Turn 90°** makes it run the other way.',
        'To put it elsewhere, press **Draw the ridge line** and click its two ends on opposite sides of the outline, or drag a white dot at the end of the ridge.',
        'New panels go on one side at a time. **Copy to the other side of the ridge**, in the settings of a panel set, repeats the set there.',
      ] },
      { kind: 'tip', title: 'All sheds at once', text: 'Select several sheds and press **Two slopes** under **Same for all**. Every shed gets its own ridge.' },
    ],
  },
  {
    id: 'several', title: 'Working with several sheds', lead: 'Add as many sheds as the site has. You can select several together, move them, line them up, space them and set them all alike.',
    parts: [
      { kind: 'head', text: 'Selecting' },
      { kind: 'list', items: [
        'Click a shed to select it. Hold **Ctrl** and click to add another one, or to take one out (use **Cmd** on a Mac).',
        'Press **Select several** and drag a box around the sheds. Holding **Shift** while you drag does the same.',
        'Press **Select all sheds** in the list of sheds, or **Ctrl + A**.',
        'Press **Esc** to clear the selection.',
      ] },
      { kind: 'shot', id: 'several', caption: 'Four sheds selected', notes: [
        { t: 'Select several', d: 'Then drag a box around the sheds you want.' },
        { t: 'Move handle', d: 'Drag the round orange handle to move all selected sheds. Everything on the roofs moves too.' },
        { t: 'Selected sheds', d: 'The first shed in this list stays in place, and the others line up with it. Press **Use as reference** next to another shed to make that one the first.' },
        { t: 'Line up', d: 'Puts the edges or the middles of the sheds on one line.' },
      ] },
      { kind: 'head', text: 'Lining up and spacing' },
      { kind: 'shot', id: 'group', side: true, caption: 'Tools for several sheds', notes: [
        { t: 'Line up', d: '**Top** is the north side of the first shed. **Middle** and **Centre** use the middle of the sheds instead of an edge.' },
        { t: 'Spacing', d: 'Type a gap, then press **Place side by side** or **Place one behind the other**. A gap of 0 makes the walls touch.' },
        { t: 'Equal gaps', d: 'For three or more sheds. The two outermost stay, and the others are spread evenly between them.' },
        { t: 'Turn to match the first shed', d: 'Gives every shed the same direction as the first one.' },
        { t: 'Same for all', d: 'Sets one roof height, roof shape, tilt, slope direction or edge margin on all selected sheds.' },
        { t: 'Duplicate and delete', d: 'Works on all selected sheds, with everything on them.' },
      ] },
      { kind: 'steps', items: [
        'Click the shed that is already in the right place. It becomes the reference.',
        'Hold **Ctrl** and click the others.',
        'If they stand at different angles, press **Turn to match the first shed**.',
        'Type the gap and press **Place side by side**. This also puts the top edges on one line.',
        'To keep the distances as they are and only straighten the row, press **Top** instead.',
      ] },
      { kind: 'text', text: 'To repeat a shed, select it and use **Make copies**: choose how many, the gap and the direction. The copies include the panel sets, obstructions, walkways and no-panel areas.' },
      { kind: 'important', title: 'Sheds do not run into each other', text: 'A move that would make two sheds overlap is not carried out, and a message tells you which sheds are in the way. Sheds that share a wall are fine. Undo takes back any step.' },
    ],
  },
  {
    id: 'keepout', title: 'No-panel areas', lead: 'Mark any part of a roof that must stay free, such as damaged sheets or a maintenance path.',
    parts: [
      { kind: 'shot', id: 'keepout', caption: 'A no-panel area on a roof', notes: [
        { t: 'No-panel area', d: 'Press this, then click the corners of the area. Click the first corner again to finish.' },
        { t: 'The area', d: 'Shown in red. Panels that touch it are taken out at once.' },
        { t: 'Details', d: 'Rename or delete the area. When you delete it, the panels come back.' },
      ] },
    ],
  },
  {
    id: 'panels', title: 'Placing panels', lead: 'Panels are placed in sets. A set is a grid of rows and columns, and a shed can hold as many sets as you need.',
    parts: [
      { kind: 'steps', items: [
        'Select the shed and press **Add panel set**. The set starts with 1 row and 1 column. In a residential project you are first asked for the length of the legs, and the set starts as a table of 2 rows and 3 columns, facing south.',
        'Choose the module, then enter the rows and columns.',
        'Set the gaps and the mounting structure.',
        'Drag the set into place, or move it with the arrow keys: 0.1 m a step, or 1 m with **Shift**.',
      ] },
      { kind: 'shot', id: 'panelset', side: true, caption: 'Details of a panel set', notes: [
        { t: 'Summary', d: 'Panels really placed, their capacity, and the size of the set on plan.' },
        { t: 'Rows and columns', d: 'Panels that would fall outside the roof or in the edge margin are left out, and a note tells you how many.' },
        { t: 'Gaps', d: 'The space between panels and between rows. **Walkway gap after every** leaves a wider gap at regular steps.' },
        { t: 'Structure', d: 'The structure decides whether panels are portrait or landscape.' },
        { t: 'Tilt and direction', d: 'On a sloped roof the panels lie on the roof, unless you give the set its own tilt.' },
      ] },
      { kind: 'table', head: ['Structure', 'Panels', 'Tilt'], rows: [
        ['Long rail', 'Landscape', 'Follows the roof'], ['Mono rail', 'Portrait', 'Follows the roof'], ['Mini rail', 'Landscape', 'Follows the roof'],
        ['Standing seam', 'Landscape', 'Follows the roof'], ['Reverse tilt', 'Landscape or portrait', '12° to start with, facing away from the roof slope'],
      ] },
      { kind: 'head', text: 'Homes: front and back legs' },
      { kind: 'text', text: 'On a flat home roof the panels stand on the **Traditional stand**: short legs in front, long legs behind, each in a concrete block. When you add a panel set, the question **How long are the legs?** appears.' },
      { kind: 'steps', items: [
        'Choose **Feet** or **Metres**. Enter the **Front leg** and the **Back leg**, measured from the top of the concrete block up to the steel.',
        'Look at the side view. It shows the tilt that follows from the two lengths. With 2 rows of panels, legs of 6 and 7.5 feet give about 10°.',
        'Press **Add panels**. The stand appears with the panels in 3D, in the 3D view and in the AR view.',
      ] },
      { kind: 'text', text: 'You can change the legs later in the details of the panel set. A new front leg takes the back leg along, so the tilt stays. A new back leg changes the tilt, and a new tilt changes the back leg. With more or fewer rows the legs keep their length and the tilt changes. Choose the landscape version of the stand for panels lying on their long side.' },
      { kind: 'head', text: 'Other stands for flat home roofs' },
      { kind: 'text', text: 'These hold the panels upright (portrait) at a tilt of 10°, which you can change. **Clear height under the panels** is measured from the roof to the lowest panel edge.' },
      { kind: 'table', head: ['Stand', 'Clear height', 'Use it for'], rows: [
        ['Low stand', '0.3 to 1 m', 'A roof that is not needed for anything else'],
        ['Medium stand', '1 to 2 m', 'Room for cleaning, and for low tanks and pipes'],
        ['Elevated stand', '2 to 3 m, 2.44 m to start with', 'A roof the family goes on using: you can walk under the panels'],
        ['High elevated stand', '3 to 6 m', 'Clearing a stair room or a high water tank'],
        ['Ballast, no drilling', '0.07 to 0.15 m', 'A roof that must not be drilled. Concrete blocks hold the panels down'],
      ] },
      { kind: 'important', title: 'The stand is a drawing, not a structural design', text: 'Legs, rafters and purlins are drawn in the smallest steel sizes of the government guidelines. A structural engineer must confirm them for the roof and the local wind.' },
      { kind: 'head', text: 'Taking out single panels' },
      { kind: 'shot', id: 'single', caption: 'Adding and removing single panels', notes: [
        { t: 'Add / remove panels', d: 'Turns the tool on. Press **Esc** when you are done.' },
        { t: 'Panels', d: 'Click a panel to take it out. Its place stays visible as a faded slot. Click the slot to put the panel back.' },
      ] },
      { kind: 'important', title: 'Nothing is filled in for you', text: 'SunCraft3D does not fill the roof by itself, so the layout is always the one you decided on. Check the number of modules in the design summary before you send a report.' },
      { kind: 'text', text: 'Panel sets, obstructions and walkways can be lined up as well. Hold **Ctrl** and click them one after the other, then use the same tools as for sheds. They never overlap, and a set never leaves its shed.' },
    ],
  },
  {
    id: 'extras', title: 'Obstructions and walkways', lead: 'Anything that stands on or near the roof. Panels cannot be placed over these, and the shadows of obstructions count in the generation. So do the shadows of taller sheds next to lower ones.',
    parts: [
      { kind: 'shot', id: 'extras', caption: 'Obstructions and a walkway on a roof', notes: [
        { t: 'Add obstruction', d: 'Choose **Skylight**, **Exhaust fan** or **Custom**. Residential projects get the custom box straight away.' },
        { t: 'Add walkway', d: 'A yellow grating, 0.31 m wide and 3.66 m long to start with. **Duplicate** adds the next length end to end.' },
        { t: 'On the roof', d: 'Items on a shed follow the tilt of its roof. Drag them into place.' },
        { t: 'Details', d: 'Type the exact size, height, rotation and position.' },
      ] },
      { kind: 'tip', title: 'Neighbouring buildings and trees', text: 'Add a custom obstruction on open ground beside the shed, with its real height. Its shadow is then included in the generation.' },
    ],
  },
  {
    id: 'phone', title: 'On a phone or tablet', lead: 'Everything works by touch. On a phone, the tools are along the bottom of the screen and the details open as a panel.',
    parts: [
      { kind: 'shot', id: 'phone', side: true, caption: 'Drawing a shed on a phone', notes: [
        { t: 'Undo, 2D and 3D', d: 'The three dots open the 3D view and the report, and for a home also the view on the real roof.' },
        { t: 'Crosshair', d: 'It stays in the middle. Move the map under it until it is exactly on a corner of the roof.' },
        { t: 'Set first corner', d: 'Fixes the corner under the crosshair. Move the map to the next corner and press **Add corner**. **Undo** takes back the last one.' },
      ] },
      { kind: 'table', head: ['To do this', 'Use your fingers like this'], rows: [
        ['Move the map', 'Drag with one finger. In 3D, one finger turns the view'],
        ['Zoom', 'Pinch with two fingers. In 3D, two fingers also move the view'],
        ['Select a shed, a panel set or another item', 'Tap it'],
        ['Move a shed', 'Select it, then drag the round orange handle in its middle'],
        ['Move a panel set or an obstruction', 'Select it, then drag it'],
        ['Move by exact steps', 'Select the item, press **Move** and use the arrows'],
        ['Correct a corner', 'Select the shed, then drag an orange corner dot. A magnifier shows what is under your finger'],
        ['Change rows and columns', 'Select the panel set and press **−** or **+**, or type the number'],
        ['Select several sheds', 'Press **Select**, tap each shed, then press **Done**'],
        ['See the totals and calculate', 'Press **Summary**'],
      ] },
    ],
  },
  {
    id: 'saving', title: 'Undo and automatic saving', lead: 'There is no save button. Changes save by themselves about a second after you make them.',
    parts: [
      { kind: 'table', head: ['Message in the top bar', 'What it means'], rows: [
        ['✓ Saved', 'Everything is stored. You can close the page.'],
        ['Unsaved changes… or Saving…', 'Wait a moment before you close the page.'],
        ['Could not save', 'Usually the internet connection. Keep the page open. It tries again, and you can also press **Retry**.'],
        ['Not saved: changed in another window', 'The same design was edited somewhere else. Press **Load the other version**, or **Keep mine and replace it**. The version you do not choose is lost.'],
      ] },
      { kind: 'text', text: '**Undo** and **Redo** go back up to 80 steps while the editor stays open. They start fresh each time you open it.' },
      { kind: 'important', title: 'One design, one person at a time', text: 'Do not edit the same design in two windows. To let two people try ideas, duplicate the design first.' },
    ],
  },
  {
    id: 'sun', title: 'Sun and shadows', lead: 'See where shadows fall at any time of the year, before you calculate.',
    parts: [
      { kind: 'shot', id: 'sun', caption: 'Shadows in the editor, in 3D', notes: [
        { t: '3D', d: 'Shadows also show in 2D plan, but 3D makes it clear what causes them.' },
        { t: 'Show shadows', d: 'Turns the sun on.' },
        { t: 'Date and time', d: 'Drag the sliders. The date is always the 21st of the month.' },
      ] },
      { kind: 'tip', title: 'The hardest time to check', text: 'In India, 21 December has the longest shadows. If panels are clear between 9 AM and 4 PM on that day, shading is low all year.' },
    ],
  },
  {
    id: 'generation', title: 'Calculating generation', lead: 'Estimates how much electricity the plant produces in its first year.',
    parts: [
      { kind: 'shot', id: 'generation', caption: 'The design summary after a calculation', notes: [
        { t: 'Calculate or recalculate', d: 'Also in the editor, when nothing is selected. It takes a few seconds, and a little longer the first time because the weather data is loaded.' },
        { t: 'Plant size and performance', d: 'Capacity, DC:AC ratio, performance ratio, specific generation and shadow-free time.' },
        { t: 'Month by month', d: 'AC energy for each month. Point at a bar for the exact figure.' },
      ] },
      { kind: 'table', head: ['Figure', 'Meaning'], rows: [
        ['kWp', 'Total rated power of the panels (DC).'],
        ['Annual generation', 'Electricity delivered in the first year, in kWh (units) or MWh (1,000 units).'],
        ['Specific generation', 'Units per kWp in a year. Use it to compare plants of different sizes.'],
        ['Performance ratio', 'The share of the sunlight on the panels that becomes usable electricity.'],
        ['Shadow-free time', 'The share of the sun hours in which the panels are not in shadow.'],
      ] },
      { kind: 'important', title: 'Calculate again after every change', text: 'When you change the layout, the old figures stay on the screen with a note that they are out of date. Recalculate before you use them or share a report.' },
    ],
  },
  {
    id: 'view', title: 'The 3D view', lead: 'A clean presentation of the finished plant, for you and for your customer.',
    parts: [
      { kind: 'shot', id: 'view', caption: 'The 3D view', notes: [
        { t: 'Model', d: 'Drag to rotate, right-drag to pan, scroll to zoom.' },
        { t: 'Top view or 3D', d: '**Fit to layout** next to it brings the whole plant back into view.' },
        { t: 'Add / remove panels', d: 'Small corrections can be made here too. They save by themselves.' },
        { t: 'Sun path simulation', d: 'Choose the date and time, or press one of the quick views.' },
        { t: 'Solar access and irradiance', d: 'Colour the panels by how free of shade they are, or by how much sunlight they get. Calculate generation first.' },
      ] },
      { kind: 'shot', id: 'access', tall: 66, caption: 'Solar access map: green panels are free of shadow, red panels are shaded most', notes: [] },
    ],
  },
  {
    id: 'ar', title: 'The panels on the real roof (AR)', lead: 'For residential projects. Stand on the roof, and the phone’s camera shows the designed panels on it in true size.',
    parts: [
      { kind: 'text', text: 'Open the design on the phone and press **See it on the roof (AR)**. Your customer finds the same button in a shared 3D model link.' },
      { kind: 'head', text: 'On an Android phone' },
      { kind: 'steps', items: [
        'Look at the plan on the page first. It numbers the corners of the roof, clockwise from the north-west: 1, 2, 3, 4.',
        'Press **Open the camera** and allow the camera. Point it at the roof floor and move the phone slowly until a ring appears.',
        'Go to corner 1. Put the ring exactly where the walls meet the floor and press **Mark corner 1**. Do the same at every corner, in the order of the numbers. The small plan turns with you: its top is where the phone points.',
        'After the last corner the structure goes up on the roof, and then the panels.',
        'Walk around and under them. **Hide buttons** clears the screen for a photo.',
      ] },
      { kind: 'text', text: 'If a corner cannot be reached, press **Skip corner**. At least two corners are needed, and every further one makes the place more exact. With **Place by hand** you mark nothing: you drag the design with one finger and turn it with two.' },
      { kind: 'head', text: 'Video and panorama on Android' },
      { kind: 'text', text: 'The two buttons appear as soon as the panels stand on the roof. Allow the camera when Chrome asks, or the page gets no picture to record.' },
      { kind: 'table', head: ['Button', 'What it does'], rows: [
        ['**Video**', 'Films the roof with the panels on it, without sound, for up to 2 minutes. The panels are fixed while it runs: a touch does not move them. The red button stops it'],
        ['**Panorama**', 'Stand still and turn slowly to one side. It ends by itself after a full turn, or press **Done** earlier'],
      ] },
      { kind: 'text', text: 'Then press **Save** or **Share**. A recording is gone when you leave the page, so save it first.' },
      { kind: 'head', text: 'On an iPhone or iPad' },
      { kind: 'text', text: 'Press **Open the camera** and point it at the floor. Drag the model, and turn it with two fingers, until the orange outline lies along the edges of the roof. The arrow marked N points north.' },
      { kind: 'text', text: 'This is Apple’s own camera view. Tap its round button for a photo, or hold it for a video. It has no panorama, and a touch can still move the panels.' },
      { kind: 'table', head: ['What you see', 'What to do'], rows: [
        ['The ring does not appear', 'Go where there is more light, and point at a part of the floor with marks or joints. A plain, wet or shiny floor is hard for the camera'],
        ['The side you marked has another length than in the design', 'Check on the plan that you stand at the right corner, and mark it again. If the length is still different, measure the roof and correct the design'],
        ['The panels face the wrong way by the compass', 'Press **Turn them round**, or **It is right** if they are correct'],
        ['**Video** or **Panorama** says that there is no camera picture', 'Allow the camera for this site in Chrome, and open the camera view again. Or press **Hide buttons** and use the screen recorder of the phone'],
        ['The phone cannot show the camera view', 'On Android, use Chrome and update **Google Play Services for AR**. Some phones do not support it'],
      ] },
      { kind: 'important', title: 'Watch the edge of the roof, not the screen', text: 'Stand still while you look at the phone, and stay away from edges without a wall. The camera view shows the layout. It is not a measuring tool, and it draws the panels in front of anything that really stands before them.' },
      { kind: 'tip', title: 'The camera picture stays on the phone', text: 'SunCraft3D sends nothing that the camera sees. A video or panorama stays on the phone until you share it.' },
    ],
  },
  {
    id: 'check', title: 'Before you send a report', lead: 'Two minutes with this list prevent most corrections later.',
    parts: [
      { kind: 'checks', items: [
        'The number of modules and the kWp are the ones you intend to quote.',
        'The module and the inverter are the make and size you will supply.',
        'Shed lengths and heights match the measurements taken on site.',
        'Skylights, fans, neighbouring buildings and trees are in the layout with their real heights.',
        'The DC:AC ratio shows no warning.',
        'You pressed **Recalculate** after the last change.',
        'Project name, client name and display address are spelled correctly.',
        'Your logo and contact details are on the cover.',
      ] },
    ],
  },
  {
    id: 'report', title: 'The PDF report', lead: 'A complete A4 report with your logo, ready for your customer.',
    parts: [
      { kind: 'steps', items: [
        'Calculate the generation, then open **Report**.',
        'Wait until all pictures are drawn.',
        'Press **Download PDF**. The print window opens.',
        'Choose **Save as PDF**, paper **A4**, layout **Portrait**, margins **None**, and tick **Background graphics**.',
      ] },
      { kind: 'shot', id: 'report', caption: 'The report page', notes: [
        { t: 'Recalculate', d: 'Use this when the note says the layout has changed.' },
        { t: 'Share', d: 'Makes a link to this report.' },
        { t: 'Download PDF', d: 'Saves the report as a file. It is also kept in the list on the project page.' },
        { t: 'Your logo', d: 'On the cover and at the top of every page. Your company name stands at the bottom right, and “Designed by SunCraft3D” at the bottom left.' },
      ] },
      { kind: 'shot', id: 'schedule', tall: 70, caption: 'The shed schedule: one line for every shed', notes: [] },
      { kind: 'list', items: [
        '**Cover**: the layout, capacity, number of modules and yearly generation.',
        '**System summary**: the main figures and the list of equipment.',
        '**Shed schedule**: size, roof, panels and capacity of every shed. Added when the design has more than one shed.',
        '**Monthly generation**: a chart and a table.',
        '**Shadow analysis**: 21 June and 21 December, morning and evening.',
        '**Sunlight on the panels**: the irradiance and solar access maps.',
        '**Energy flow and losses**: every step from sunlight to delivered electricity.',
      ] },
      { kind: 'tip', title: 'Colours or your logo are missing?', text: 'Tick **Background graphics** in the print window. In Chrome it is under **More settings**.' },
    ],
  },
  {
    id: 'sld', title: 'The single line diagram (SLD)', lead: 'The electrical drawing of the plant on A3, made from your finished design: strings, inverters, breakers, cables, meters and earthing.',
    parts: [
      { kind: 'steps', items: [
        'Finish the layout, and set the size and quantity of the inverters in the editor.',
        'Open **Single line diagram (PDF)** on the design page, or **SLD** in the editor.',
        'Take the **panel** and **inverter** values from their data sheets and type them in. The values you start with are typical ones.',
        'Tick **The panel and inverter values below match the data sheets**. The drawing then says **For approval** instead of **Preliminary**.',
        'Fill in the DISCOM, the consumer number and the sanctioned load, and the cable lengths under **Site and connection**.',
        'Press **Download PDF**. The file is saved directly, without a print window.',
      ] },
      { kind: 'shot', id: 'sld', caption: 'The single line diagram', notes: [
        { t: 'Drawing', d: 'It changes at once with every value. Panels and inverters always come from the design. **Zoom in** makes it larger on the screen.' },
        { t: 'Data sheet check', d: 'The tick goes away by itself when a value, the panel or the inverter changes.' },
        { t: 'Names on the drawing', d: 'Shown in the title block and next to the grid. Your company and logo come from **Settings**.' },
        { t: 'Download PDF', d: 'Saves the drawing. On a phone, **Share** sends the file straight to WhatsApp or email.' },
      ] },
      { kind: 'head', text: 'What is calculated' },
      { kind: 'list', items: [
        '**Strings**: as few as possible, as long as the inverter allows on a cold morning. Panels on different roof sides never share a string.',
        '**Inverters**: the strings are divided evenly. A warning appears when an inverter has too few inputs, or a string cannot be made.',
        '**Fuses and breakers**: from the current, with a reserve of 25 % or more. MCB up to 63 A, MCCB up to 800 A, ACB above that.',
        '**Cables**: from the breaker size, with less than 2 % voltage drop on the DC side and on the AC side.',
      ] },
      { kind: 'text', text: 'A plant with one inverter usually fits on one sheet. Larger plants get a set: sheet 1 is the diagram, sheet 2 has the cables, the strings, the data and the notes, and more sheets list every string when there are many. The values you checked are offered again in your next design with the same panel or inverter.' },
      { kind: 'important', title: 'An engineer has to check and sign it', text: 'The drawing is a complete first version for planning and for your application. A licensed electrical engineer has to check the sizes, the earthing and the rules of your DISCOM before it is used.' },
    ],
  },
  {
    id: 'share', title: 'Sharing with your customer', lead: 'Send a link. Your customer does not need an account.',
    parts: [
      { kind: 'shot', id: 'share', tall: 62, caption: 'Sharing the 3D model', notes: [
        { t: 'Copy link', d: 'Paste it into any message.' },
        { t: 'WhatsApp and email', d: 'Open a message with the link already in it.' },
        { t: 'Turn off link', d: 'The link stops working for everyone. Sharing again makes a new link.' },
      ] },
      { kind: 'table', head: ['', '3D model link', 'Report link'], rows: [
        ['Made from', 'The share button on a design card', '**Share** on the report page'],
        ['Shows', 'The design as it is now', 'The report as it was when you made it'],
        ['Your customer can', 'Rotate the model, see shadows and maps', 'Read it and download the PDF'],
        ['Client name', 'Not shown', 'Shown on the cover'],
        ['To stop it', 'Press **Turn off link**', 'Delete the report on the project page'],
      ] },
      { kind: 'important', title: 'Anyone with the link can open it', text: 'Links have no password, and they can be passed on. Send them only to people who may see the design. The client’s phone number and email are never shown through a link.' },
    ],
  },
  {
    id: 'settings', title: 'Settings', lead: 'These apply to all your projects. Press **Save settings** after a change.',
    parts: [
      { kind: 'shot', id: 'settings', caption: 'Settings', notes: [
        { t: 'Your company', d: 'Name, contact details and logo for reports and the dashboard.' },
        { t: 'Add your own module', d: 'Enter the exact name, watts and size from the datasheet. It can then be chosen in the editor and is named in the report.' },
        { t: 'Save settings', d: 'Nothing on this page is stored until you press this.' },
      ] },
      { kind: 'shot', id: 'losses', tall: 84, caption: 'Generation calculation', notes: [
        { t: 'Loss values', d: 'Dust, wiring, inverter efficiency, temperature and more. The values already there are common starting points.' },
        { t: 'Reset to defaults', d: 'Puts the original loss values back.' },
      ] },
      { kind: 'text', text: '**Password**, further down the same page, changes your password. Every other device is then signed out.' },
      { kind: 'important', title: 'New loss values need a new calculation', text: 'Designs you have already calculated keep their old figures until you press **Recalculate** in each one.' },
    ],
  },
  {
    id: 'accuracy', title: 'What the figures can and cannot tell you', lead: 'Please read this before you use a report in a quotation or a contract.',
    parts: [
      { kind: 'list', items: [
        '**Generation is an estimate.** It is based on long-term monthly averages from NASA POWER, not on a weather forecast. A real year can be higher or lower.',
        '**It is not a guarantee.** Do not promise the calculated units to a customer. For bank or tender work, have the yield checked with specialist software and a site survey.',
        '**It is not a structural design.** SunCraft3D does not check whether the roof can carry the load, wind forces or fixings. A structural engineer must do this.',
        '**It is not an electrical design.** Strings, cables, protection and earthing are not designed here.',
        '**Satellite pictures can be out of place** by a few metres, and can be some years old. Measure the roof on site before you order material.',
        '**Heights are the ones you type.** Shadows are only as accurate as the shed and obstruction heights you enter.',
      ] },
    ],
  },
  {
    id: 'privacy', title: 'Your data', lead: 'How your projects are kept, and what you can do to protect them.',
    parts: [
      { kind: 'list', items: [
        'Projects are stored online under your login. You can open them from any computer by signing in.',
        'Other companies cannot see your projects. Only people with a link you shared can see that design or report.',
        'Deleted projects, designs and reports cannot be brought back. Download the PDF of anything you must keep.',
        'Sign out on shared computers, and do not send your password to anyone.',
      ] },
    ],
  },
  {
    id: 'keys', title: 'Keyboard shortcuts', lead: 'These work in the editor when you are not typing in a box.',
    parts: [
      { kind: 'table', head: ['Keys', 'What they do'], rows: [
        ['Ctrl + click', 'Add an item to the selection, or take it out'],
        ['Shift + drag', 'Select everything inside a box (2D plan)'],
        ['Ctrl + A', 'Select all sheds'],
        ['Arrow keys', 'Move the selection 0.1 m'],
        ['Shift + arrow keys', 'Move the selection 1 m'],
        ['Ctrl + D', 'Duplicate'],
        ['Delete', 'Delete the selection'],
        ['Ctrl + Z', 'Undo'],
        ['Ctrl + Y, or Ctrl + Shift + Z', 'Redo'],
        ['Esc', 'Clear the selection, stop drawing or leave a tool'],
        ['Enter', 'Finish the outline you are drawing'],
        ['Backspace', 'Take back the last corner while drawing'],
      ] },
      { kind: 'text', text: 'On a Mac, use **Cmd** in place of Ctrl.' },
    ],
  },
  {
    id: 'glossary', title: 'Glossary', lead: 'The technical words used in SunCraft3D and in the report.',
    parts: [
      { kind: 'table', head: ['Term', 'Meaning'], rows: [
        ['AC capacity', 'The total rated output of the inverters, in kW.'],
        ['Azimuth', 'A compass direction in degrees: 0 is north, 90 east, 180 south, 270 west.'],
        ['DC capacity (kWp)', 'The total rated power of the modules under test conditions.'],
        ['DC:AC ratio', 'DC capacity divided by AC capacity.'],
        ['Edge margin', 'A strip along the roof edge that is kept free of panels.'],
        ['Inverter clipping', 'Energy lost when the panels could give more than the inverter can deliver.'],
        ['Irradiance', 'The sunlight energy that reaches a surface. Reports give it in kWh per m².'],
        ['Module', 'One solar panel.'],
        ['Obstruction', 'Anything on or near the roof that blocks panels or throws a shadow.'],
        ['Panel set', 'A block of panels in rows and columns, placed and moved as one.'],
        ['Ridge', 'The highest line of a roof, where its two slopes meet.'],
        ['Single line diagram (SLD)', 'A drawing that shows how panels, inverters, breakers, meters and the grid are connected.'],
        ['Solar access', 'How much of the time a panel is free of shadow.'],
        ['String', 'Panels wired one after the other. Their voltages add up.'],
        ['Tilt', 'The slope of a roof or panel, in degrees from level.'],
        ['Unit', 'One kilowatt-hour (kWh) of electricity.'],
      ] },
    ],
  },
  {
    id: 'faq', title: 'Questions and problems', lead: 'Quick answers to what people ask most.',
    parts: [
      { kind: 'faq', items: [
        { q: 'The app says my Google Maps link has no exact position.', a: 'Links shared from a phone often hold only a name. Press and hold on the roof in Google Maps, copy the coordinates and paste them in the location box.' },
        { q: 'The satellite picture is blurred.', a: 'The sharpness depends on what is available for that place. Draw the shed by its dimensions, or type the measured length and width after drawing.' },
        { q: 'Some of my panels are missing from a set.', a: 'They would fall outside the shed, in its edge margin or in a no-panel area. The panel set says how many. Reduce the rows or columns, move the set, or make the edge margin smaller.' },
        { q: 'I cannot move a panel set where I want it.', a: 'Sets stay on their shed and may not overlap anything else. Move the obstruction or the other set first.' },
        { q: 'I clicked a shed and selected the panels instead.', a: 'Click a free part of the roof. You can also click the shed in the list on the right, which shows when nothing is selected.' },
        { q: 'Calculate generation is grey.', a: 'There are no panels in the design yet. Add at least one panel set.' },
        { q: 'It could not download the weather data.', a: 'The weather service did not answer. Check your internet connection and try again in a few minutes.' },
        { q: 'The 3D view does not start.', a: 'Turn on hardware acceleration in the browser settings, then reload the page. Updating the browser also helps.' },
        { q: 'I forgot my password.', a: 'Contact the person who gave you access to SunCraft3D. They can give you a new first password; your projects stay as they are.' },
        { q: 'My customer says the link does not work.', a: 'The link was turned off, or the design, report or project was deleted. Share it again and send the new link.' },
      ] },
    ],
  },
];
