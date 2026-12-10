// College basketball team colors (NCAAM and NCAAW share them), keyed by the
// school slugs KENYON and HOLDSCLAW use (see team-colors.js). [first season,
// last season (9999 = ongoing), primary, secondary]. Seasons are the sites'
// keys (the year of the NCAA tournament, so 2025 = 2024-25); a school's era
// starts with its first Division I season on either site.
//
// Source: schools that play FBS football use the college football colors
// (team-colors-cfb.js, reviewed with Ronjan 2026-10-22); the rest come from
// Wikipedia's school color data (Module:College color/data, cited to each
// school's brand guide). One era per school. Reviewed with Ronjan 2026-12-10
// (https://claude.ai/artifact/49E9mWey4CaBBudYispAB8).
//
// `confirmed` (at the bottom) is the last season these were checked for
// rebrands and new teams.
TeamColors.register("CBB", {
  "abilene-christian": [[2014, 9999, "#4F2170", "#FFFFFF"]],   // purple / white
  "air-force": [[1985, 9999, "#003594", "#B2B4B2"]],   // blue / silver
  "akron": [[1985, 9999, "#041E42", "#A89968"]],   // blue / gold
  "alabama": [[1985, 9999, "#B30838", "#FFFFFF"]],   // crimson / white
  "alabama-am": [[2000, 9999, "#660000", "#FFFFFF"]],   // maroon / white
  "alabama-birmingham": [[1985, 9999, "#1A5632", "#FDB913"]],   // UAB Green / UAB Gold
  "alabama-state": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "albany-ny": [[2000, 9999, "#46166B", "#FFFFFF"]],   // purple
  "alcorn-state": [[1985, 9999, "#512D6D", "#FFFFFF"]],   // purple
  "american": [[1985, 9999, "#005099", "#FFFFFF"]],   // blue / white
  "appalachian-state": [[1985, 9999, "#222222", "#FFCC00"]],   // black / gold
  "arizona": [[1985, 9999, "#AB0520", "#0C234B"]],   // cardinal / navy
  "arizona-state": [[1985, 9999, "#7D2248", "#FFC72C"]],   // maroon / gold
  "arkansas": [[1985, 9999, "#A41F35", "#FFFFFF"]],   // cardinal / white
  "arkansas-little-rock": [[1985, 9999, "#6E2639", "#FFFFFF"]],   // maroon / white
  "arkansas-pine-bluff": [[1999, 9999, "#000000", "#FFFFFF"]],   // black
  "arkansas-state": [[1985, 9999, "#CC092F", "#000000"]],   // scarlet / black
  "armstrong": [[1987, 1987, "#6B212A", "#FFFFFF"]],   // maroon
  "army": [[1985, 9999, "#2C2A29", "#D3BC8D"]],   // black / gold / gray
  "auburn": [[1985, 9999, "#03244D", "#F26522"]],   // navy blue / burnt orange
  "augusta-state": [[1985, 1991, "#002F55", "#FFFFFF"]],   // navy
  "austin-peay": [[1985, 9999, "#C41E3A", "#FFFFFF"]],   // red / white
  "ball-state": [[1985, 9999, "#BA0C2F", "#FFFFFF"]],   // cardinal / white
  "baylor": [[1985, 9999, "#154734", "#FFB81C"]],   // green / gold
  "bellarmine": [[2021, 9999, "#660000", "#FFFFFF"]],   // scarlet
  "belmont": [[2000, 9999, "#00205B", "#FFFFFF"]],   // navy / white
  "bethune-cookman": [[1985, 9999, "#6F263D", "#FFFFFF"]],   // maroon
  "binghamton": [[2002, 9999, "#005A43", "#FFFFFF"]],   // dark green / white
  "birmingham-southern": [[2002, 2007, "#000000", "#FFFFFF"]],   // black
  "boise-state": [[1985, 9999, "#0033A0", "#D64309"]],   // blue / orange
  "boston-college": [[1985, 9999, "#8C2232", "#DBCCA6"]],   // maroon / gold
  "boston-university": [[1985, 9999, "#CC0000", "#FFFFFF"]],   // scarlet / white
  "bowling-green-state": [[1985, 9999, "#4F2C1D", "#FF7300"]],   // brown / orange
  "bradley": [[1985, 9999, "#A50000", "#FFFFFF"]],   // red / white
  "brigham-young": [[1985, 9999, "#003DA5", "#FFFFFF"]],   // blue / white
  "brooklyn": [[1985, 1992, "#862041", "#FFFFFF"]],   // maroon
  "brown": [[1985, 9999, "#4E3629", "#FFFFFF"]],   // seal brown / white
  "bryant": [[2009, 9999, "#231F20", "#FFFFFF"]],   // black
  "bucknell": [[1985, 9999, "#003865", "#FFFFFF"]],   // blue
  "buffalo": [[1992, 9999, "#005BBB", "#FFFFFF"]],   // royal blue / white
  "butler": [[1985, 9999, "#13294B", "#FFFFFF"]],   // blue / white
  "cal-poly": [[1995, 9999, "#154734", "#FFFFFF"]],   // Poly green
  "cal-state-bakersfield": [[2008, 9999, "#003594", "#FFFFFF"]],   // blue
  "cal-state-fullerton": [[1985, 9999, "#00244E", "#FFFFFF"]],   // navy blue / white
  "cal-state-northridge": [[1991, 9999, "#CE1126", "#FFFFFF"]],   // red / white
  "california": [[1985, 9999, "#041E42", "#FFC72C"]],   // blue / gold
  "california-baptist": [[2019, 9999, "#002554", "#FFFFFF"]],   // navy blue
  "california-davis": [[2005, 9999, "#002855", "#FFFFFF"]],   // Yale blue
  "california-irvine": [[1985, 9999, "#0C2340", "#FFFFFF"]],   // blue
  "california-riverside": [[2002, 9999, "#003DA5", "#FFFFFF"]],   // blue
  "california-san-diego": [[2021, 9999, "#182B49", "#FFFFFF"]],   // blue
  "california-santa-barbara": [[1985, 9999, "#003660", "#FFFFFF"]],   // blue
  "campbell": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "canisius": [[1985, 9999, "#0E2756", "#FFFFFF"]],   // blue
  "centenary-la": [[1985, 2011, "#8A2432", "#FFFFFF"]],   // maroon / white
  "central-arkansas": [[2007, 9999, "#582C83", "#FFFFFF"]],   // purple
  "central-connecticut-state": [[1987, 9999, "#1A4784", "#FFFFFF"]],   // blue / white
  "central-florida": [[1985, 9999, "#000000", "#B7A369"]],   // black / gold
  "central-michigan": [[1985, 9999, "#6A0032", "#FFC82E"]],   // maroon / gold
  "charleston-southern": [[1985, 9999, "#002855", "#FFFFFF"]],   // blue
  "charlotte": [[1985, 9999, "#005035", "#FFFFFF"]],   // green / white
  "chattanooga": [[1985, 9999, "#00386B", "#FFFFFF"]],   // navy
  "chicago-state": [[1985, 9999, "#006666", "#FFFFFF"]],   // green / white
  "cincinnati": [[1985, 9999, "#E00122", "#000000"]],   // red / black
  "citadel": [[1985, 9999, "#002856", "#FFFFFF"]],   // white
  "clemson": [[1985, 9999, "#F56600", "#522D80"]],   // orange / regalia
  "cleveland-state": [[1985, 9999, "#006A4D", "#FFFFFF"]],   // forest green / white
  "coastal-carolina": [[1987, 9999, "#006F71", "#A27752"]],   // teal / bronze / black
  "colgate": [[1985, 9999, "#821019", "#FFFFFF"]],   // maroon / white
  "college-of-charleston": [[1992, 9999, "#76232F", "#FFFFFF"]],   // maroon / white
  "colorado": [[1985, 9999, "#000000", "#CFB87C"]],   // black / gold / silver
  "colorado-state": [[1985, 9999, "#1E4D2B", "#C8C372"]],   // green / gold
  "columbia": [[1985, 9999, "#B9D9EB", "#000000"]],   // Columbia blue
  "connecticut": [[1985, 9999, "#000E2F", "#FFFFFF"]],   // national flag blue / white
  "coppin-state": [[1986, 9999, "#003056", "#FFFFFF"]],   // blue
  "cornell": [[1985, 9999, "#B31B1B", "#FFFFFF"]],   // carnelian red / white
  "creighton": [[1985, 9999, "#005CA9", "#FFFFFF"]],   // blue / white
  "dartmouth": [[1985, 9999, "#00693E", "#FFFFFF"]],   // Dartmouth green / white
  "davidson": [[1985, 9999, "#D02139", "#FFFFFF"]],   // red
  "dayton": [[1985, 9999, "#002F87", "#FFFFFF"]],   // blue
  "delaware": [[1985, 9999, "#00539F", "#FFD200"]],   // royal blue / gold
  "delaware-state": [[1985, 9999, "#D51C28", "#004D74"]],   // red / dark blue
  "denver": [[1999, 9999, "#BA0C2F", "#FFFFFF"]],   // crimson
  "depaul": [[1985, 9999, "#003DA5", "#FFFFFF"]],   // DePaul blue
  "detroit-mercy": [[1985, 9999, "#A6093D", "#FFFFFF"]],   // red / white
  "dixie-state": [[2021, 9999, "#003058", "#FFFFFF"]],   // navy blue / white
  "drake": [[1985, 9999, "#1B4677", "#FFFFFF"]],   // blue / white
  "drexel": [[1985, 9999, "#07294D", "#FFFFFF"]],   // navy blue
  "duke": [[1985, 9999, "#013088", "#FFFFFF"]],   // Duke blue / white
  "duquesne": [[1985, 9999, "#041E42", "#FFFFFF"]],   // blue
  "east-carolina": [[1985, 9999, "#582C83", "#FFC72C"]],   // purple / gold
  "east-tennessee-state": [[1985, 9999, "#00053E", "#FFFFFF"]],   // navy blue
  "eastern-illinois": [[1985, 9999, "#004C97", "#FFFFFF"]],   // blue
  "eastern-kentucky": [[1985, 9999, "#861F41", "#FFFFFF"]],   // maroon / white
  "eastern-michigan": [[1985, 9999, "#046A38", "#FFFFFF"]],   // green / white
  "eastern-washington": [[1985, 9999, "#B7142E", "#FFFFFF"]],   // red / white
  "elon": [[2000, 9999, "#73000A", "#FFFFFF"]],   // maroon
  "evansville": [[1985, 9999, "#470A68", "#FFFFFF"]],   // purple / white
  "fairfield": [[1985, 9999, "#E0143E", "#FFFFFF"]],   // red
  "fairleigh-dickinson": [[1985, 9999, "#72293C", "#FFFFFF"]],   // burgundy
  "florida": [[1985, 9999, "#003087", "#FA4616"]],   // blue / orange
  "florida-am": [[1985, 9999, "#008344", "#FFFFFF"]],   // green
  "florida-atlantic": [[1994, 9999, "#003366", "#CC0000"]],   // blue / red
  "florida-gulf-coast": [[2008, 9999, "#004785", "#FFFFFF"]],   // cobalt blue
  "florida-international": [[1988, 9999, "#081E3F", "#B6862C"]],   // blue / gold
  "florida-state": [[1985, 9999, "#782F40", "#CEB888"]],   // garnet / gold
  "fordham": [[1985, 9999, "#72253D", "#FFFFFF"]],   // maroon / white
  "fresno-state": [[1985, 9999, "#C41230", "#13284C"]],   // cardinal red / blue
  "furman": [[1985, 9999, "#582C83", "#FFFFFF"]],   // royal purple / white
  "gardner-webb": [[2003, 9999, "#BB0000", "#FFFFFF"]],   // red
  "george-mason": [[1985, 9999, "#215732", "#FFFFFF"]],   // green
  "george-washington": [[1985, 9999, "#002D62", "#FFFFFF"]],   // blue
  "georgetown": [[1985, 9999, "#041E42", "#FFFFFF"]],   // blue
  "georgia": [[1985, 9999, "#BA0C2F", "#000000"]],   // red / black
  "georgia-southern": [[1985, 9999, "#041E42", "#FFFFFF"]],   // blue / white
  "georgia-state": [[1985, 9999, "#0039A6", "#FFFFFF"]],   // blue / white
  "georgia-tech": [[1985, 9999, "#B39051", "#003057"]],   // gold / white, navy accent
  "gonzaga": [[1985, 9999, "#041E42", "#FFFFFF"]],   // navy blue / white
  "grambling": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "grand-canyon": [[2014, 9999, "#522398", "#FFFFFF"]],   // purple / white
  "green-bay": [[1985, 9999, "#006A4D", "#FFFFFF"]],   // green / white
  "hampton": [[1996, 9999, "#265198", "#FFFFFF"]],   // reflex blue / white
  "hardin-simmons": [[1985, 1990, "#581483", "#FFFFFF"]],   // purple
  "hartford": [[1985, 2023, "#DA1A32", "#FFFFFF"]],   // scarlet / white
  "harvard": [[1985, 9999, "#A31F36", "#FFFFFF"]],   // crimson / white
  "hawaii": [
    [1985, 2000, "#005838", "#FFFFFF"],   // Rainbows era: green and white (the football colors, one season later: 2000 = 1999-2000)
    [2001, 9999, "#005838", "#231F20"]],   // 2000 rebrand to Warriors added black and silver
  "high-point": [[2000, 9999, "#330072", "#FFFFFF"]],   // purple / white
  "hofstra": [[1985, 9999, "#003591", "#FFFFFF"]],   // blue / white
  "holy-cross": [[1985, 9999, "#602D89", "#FFFFFF"]],   // royal purple
  "houston": [[1985, 9999, "#C92A39", "#FFFFFF"]],   // scarlet / white
  "houston-baptist": [[1985, 9999, "#062F87", "#FFFFFF"]],   // royal blue
  "howard": [[1985, 9999, "#003A63", "#FFFFFF"]],   // navy blue / white
  "idaho": [[1985, 9999, "#EAAB00", "#000000"]],   // Vandal gold
  "idaho-state": [[1985, 9999, "#F47920", "#000000"]],   // orange
  "illinois": [[1985, 9999, "#13294B", "#FF5F05"]],   // blue / orange
  "illinois-chicago": [[1985, 9999, "#001E62", "#FFFFFF"]],   // navy blue
  "illinois-state": [[1985, 9999, "#CE142B", "#FFFFFF"]],   // red / white
  "incarnate-word": [[2014, 9999, "#CB333B", "#FFFFFF"]],   // red / white
  "indiana": [[1985, 9999, "#990000", "#EDEBEB"]],   // crimson / cream
  "indiana-state": [[1985, 9999, "#224E92", "#FFFFFF"]],   // royal blue / white
  "iona": [[1985, 9999, "#661E2B", "#FFFFFF"]],   // maroon
  "iowa": [[1985, 9999, "#000000", "#FCD116"]],   // black / gold
  "iowa-state": [[1985, 9999, "#C8102E", "#F1BE48"]],   // cardinal / gold
  "ipfw": [[2002, 9999, "#000000", "#FFFFFF"]],   // black
  "iupui": [[1999, 9999, "#990000", "#FFFFFF"]],   // red
  "jackson-state": [[1985, 9999, "#002147", "#FFFFFF"]],   // navy blue / white
  "jacksonville": [[1985, 9999, "#004E42", "#FFFFFF"]],   // green / white
  "jacksonville-state": [[1996, 9999, "#CA2026", "#FFFFFF"]],   // red / white
  "james-madison": [[1985, 9999, "#450084", "#B3A369"]],   // purple / gold
  "kansas": [[1985, 9999, "#0051BA", "#E8000D"]],   // blue / crimson
  "kansas-state": [[1985, 9999, "#330A57", "#FFFFFF"]],   // royal purple / white
  "kennesaw-state": [[2006, 9999, "#0B1315", "#FDBB30"]],   // black / gold
  "kent-state": [[1985, 9999, "#002664", "#EFAB00"]],   // navy blue / gold
  "kentucky": [[1985, 9999, "#0033A0", "#FFFFFF"]],   // blue / white
  "la-salle": [[1985, 9999, "#003057", "#FFFFFF"]],   // blue
  "lafayette": [[1985, 9999, "#910029", "#FFFFFF"]],   // maroon / white
  "lamar": [[1985, 9999, "#E31937", "#FFFFFF"]],   // red / white
  "le-moyne": [[2024, 9999, "#00452A", "#FFFFFF"]],   // green
  "lehigh": [[1985, 9999, "#653819", "#FFFFFF"]],   // brown / white
  "liberty": [[1989, 9999, "#0A254E", "#B72025"]],   // blue / white / red
  "lindenwood": [[2023, 9999, "#000000", "#FFFFFF"]],   // black
  "lipscomb": [[2001, 9999, "#331E54", "#FFFFFF"]],   // purple
  "long-beach-state": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "long-island-university": [[1985, 9999, "#231F20", "#FFFFFF"]],   // black
  "longwood": [[2005, 9999, "#002147", "#FFFFFF"]],   // blue / white
  "louisiana-lafayette": [[1985, 9999, "#CE181E", "#FFFFFF"]],   // vermilion / white
  "louisiana-monroe": [[1985, 9999, "#840029", "#FDB913"]],   // maroon / gold
  "louisiana-state": [[1985, 9999, "#461D7C", "#FDD023"]],   // purple / gold
  "louisiana-tech": [[1985, 9999, "#003087", "#CB333B"]],   // blue / red
  "louisville": [[1985, 9999, "#C9001F", "#000000"]],   // red / black
  "loyola-il": [[1985, 9999, "#582931", "#FFFFFF"]],   // maroon
  "loyola-marymount": [[1985, 9999, "#AB0C2F", "#FFFFFF"]],   // crimson
  "loyola-md": [[1985, 9999, "#005A3C", "#FFFFFF"]],   // green
  "maine": [[1985, 9999, "#003263", "#FFFFFF"]],   // navy / white
  "manhattan": [[1985, 9999, "#00703C", "#FFFFFF"]],   // green / white
  "marist": [[1985, 9999, "#C8102E", "#FFFFFF"]],   // red / white
  "marquette": [[1985, 9999, "#003366", "#FFFFFF"]],   // blue
  "marshall": [[1985, 9999, "#00B140", "#FFFFFF"]],   // Kelly green / white
  "maryland": [[1985, 9999, "#CE1126", "#000000"]],   // red / white / black / gold
  "maryland-baltimore-county": [[1987, 9999, "#000000", "#FFFFFF"]],   // black
  "maryland-eastern-shore": [[1985, 9999, "#651D32", "#FFFFFF"]],   // maroon
  "massachusetts": [[1985, 9999, "#881C1C", "#FFFFFF"]],   // maroon / white
  "massachusetts-lowell": [[2014, 9999, "#0067B1", "#FFFFFF"]],   // blue / white
  "mcneese-state": [[1985, 9999, "#00529B", "#FFFFFF"]],   // royal blue
  "memphis": [[1985, 9999, "#004991", "#8E908F"]],   // blue / gray
  "mercer": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "mercyhurst": [[2025, 9999, "#0F4F44", "#FFFFFF"]],   // forest green
  "merrimack": [[2020, 9999, "#003768", "#FFFFFF"]],   // blue
  "miami-fl": [[1986, 9999, "#005030", "#F05A00"]],   // green / white / orange
  "miami-oh": [[1985, 9999, "#B61E2E", "#FFFFFF"]],   // red / white (Redskins through 1996, RedHawks since)
  "michigan": [[1985, 9999, "#00274C", "#FFCB05"]],   // blue / maize
  "michigan-state": [[1985, 9999, "#173F35", "#FFFFFF"]],   // green / white
  "middle-tennessee": [[1985, 9999, "#0066CC", "#FFFFFF"]],   // royal blue / white
  "milwaukee": [[1991, 9999, "#222222", "#FFFFFF"]],   // black
  "minnesota": [[1985, 9999, "#5B0013", "#FFB71E"]],   // maroon / gold
  "mississippi": [[1985, 9999, "#CE1126", "#14213D"]],   // red home jerseys with navy; official colors kept over the powder blue home jersey used since 2020 (Ronjan's call)
  "mississippi-state": [[1985, 9999, "#5D1725", "#FFFFFF"]],   // maroon / white
  "mississippi-valley-state": [[1985, 9999, "#046A38", "#FFFFFF"]],   // forest green / white
  "missouri": [[1985, 9999, "#000000", "#FDB719"]],   // black / gold
  "missouri-kansas-city": [[1990, 9999, "#004B87", "#FFFFFF"]],   // blue
  "missouri-state": [[1985, 9999, "#5E0009", "#FFFFFF"]],   // maroon / white
  "monmouth": [[1985, 9999, "#041E42", "#FFFFFF"]],   // midnight blue / white
  "montana": [[1985, 9999, "#5E001D", "#FFFFFF"]],   // maroon
  "montana-state": [[1985, 9999, "#00205B", "#FFFFFF"]],   // blue
  "morehead-state": [[1985, 9999, "#005EB8", "#FFFFFF"]],   // blue
  "morgan-state": [[1985, 9999, "#002D74", "#FFFFFF"]],   // blue
  "mount-st-marys": [[1989, 9999, "#002F6C", "#FFFFFF"]],   // blue / white
  "murray-state": [[1985, 9999, "#002144", "#FFFFFF"]],   // navy blue
  "navy": [[1985, 9999, "#00225B", "#B5A67C"]],   // navy blue / gold
  "nebraska": [[1985, 9999, "#D00000", "#F5F1E7"]],   // scarlet / cream
  "nebraska-omaha": [[2012, 9999, "#000000", "#FFFFFF"]],   // black
  "nevada": [[1985, 9999, "#041E42", "#74767B"]],   // navy blue / silver
  "nevada-las-vegas": [[1985, 9999, "#CF0A2C", "#CAC8C8"]],   // scarlet / gray
  "new-hampshire": [[1985, 9999, "#041E42", "#FFFFFF"]],   // blue / white
  "new-haven": [[2026, 9999, "#004B8D", "#FFFFFF"]],   // blue
  "new-mexico": [[1985, 9999, "#BA0C2F", "#A7A8AA"]],   // cherry / silver
  "new-mexico-state": [[1985, 9999, "#7E141B", "#FFFFFF"]],   // crimson / white
  "new-orleans": [[1985, 9999, "#461D7C", "#FDD023"]],   // Privateers Purple / Privateers Gold
  "niagara": [[1985, 9999, "#582C83", "#FFFFFF"]],   // purple / white
  "nicholls-state": [[1985, 9999, "#C41230", "#FFFFFF"]],   // red
  "njit": [[2007, 9999, "#CC0000", "#FFFFFF"]],   // red / white
  "norfolk-state": [[1998, 9999, "#007B5E", "#FFFFFF"]],   // green
  "north-alabama": [[2019, 9999, "#592B8A", "#FFFFFF"]],   // purple
  "north-carolina": [[1985, 9999, "#7BAFD4", "#FFFFFF"]],   // Carolina blue / white
  "north-carolina-asheville": [[1987, 9999, "#003DA5", "#FFFFFF"]],   // royal blue / white
  "north-carolina-at": [[1985, 9999, "#004684", "#FFFFFF"]],   // blue
  "north-carolina-central": [[2008, 9999, "#862633", "#FFFFFF"]],   // maroon
  "north-carolina-greensboro": [[1992, 9999, "#0F2044", "#FFFFFF"]],   // navy / white
  "north-carolina-state": [[1985, 9999, "#CC0000", "#FFFFFF"]],   // red / white
  "north-carolina-wilmington": [[1985, 9999, "#006666", "#FFFFFF"]],   // teal
  "north-dakota": [[2009, 9999, "#009A44", "#FFFFFF"]],   // Kelly green / white
  "north-dakota-state": [[2006, 9999, "#005643", "#FFC82E"]],   // green / yellow
  "north-florida": [[2006, 9999, "#00246B", "#FFFFFF"]],   // navy blue
  "north-texas": [[1985, 9999, "#00853E", "#FFFFFF"]],   // green / white
  "northeastern": [[1985, 9999, "#D41B2C", "#FFFFFF"]],   // red
  "northern-arizona": [[1985, 9999, "#002454", "#FFFFFF"]],   // blue
  "northern-colorado": [[2005, 9999, "#013C65", "#FFFFFF"]],   // blue
  "northern-illinois": [[1985, 9999, "#BA0C2F", "#27251F"]],   // cardinal / black
  "northern-iowa": [[1985, 9999, "#500778", "#FFFFFF"]],   // purple
  "northern-kentucky": [[2013, 9999, "#000000", "#FFFFFF"]],   // black / white
  "northwestern": [[1985, 9999, "#582C83", "#FFFFFF"]],   // purple / white
  "northwestern-state": [[1985, 9999, "#492F92", "#FFFFFF"]],   // purple / white
  "notre-dame": [[1985, 9999, "#0C2340", "#C99700"]],   // blue / gold
  "oakland": [[2000, 9999, "#000000", "#FFFFFF"]],   // black
  "ohio": [[1985, 9999, "#154734", "#FFFFFF"]],   // hunter green / white
  "ohio-state": [[1985, 9999, "#BA0C2F", "#A7B1B7"]],   // scarlet / gray
  "oklahoma": [[1985, 9999, "#841617", "#F0EBC4"]],   // crimson / cream
  "oklahoma-city": [[1985, 1985, "#004B87", "#FFFFFF"]],   // blue / white
  "oklahoma-state": [[1985, 9999, "#FE5C00", "#000000"]],   // orange / black
  "old-dominion": [[1985, 9999, "#003767", "#95999C"]],   // slate blue / silver / light blue
  "oral-roberts": [[1985, 9999, "#002462", "#FFFFFF"]],   // navy blue / white
  "oregon": [[1985, 9999, "#007030", "#FEE11A"]],   // green / yellow
  "oregon-state": [[1985, 9999, "#D73F09", "#000000"]],   // orange / black
  "pacific": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "penn-state": [[1985, 9999, "#001E44", "#FFFFFF"]],   // Blue / white
  "pennsylvania": [[1985, 9999, "#011F5B", "#FFFFFF"]],   // blue
  "pepperdine": [[1985, 9999, "#00205C", "#FFFFFF"]],   // blue / white
  "pittsburgh": [
    [1985, 1997, "#003594", "#FFB81C"],   // royal blue and gold (the football eras, one season later)
    [1998, 2019, "#1C2957", "#CDB87D"],   // 1997 rebrand: navy and Vegas gold
    [2020, 9999, "#003594", "#FFB81C"]],   // 2019: back to royal blue and gold
  "portland": [[1985, 9999, "#330072", "#FFFFFF"]],   // purple / white
  "portland-state": [[1997, 9999, "#154734", "#FFFFFF"]],   // green / white
  "prairie-view": [[1985, 9999, "#4F2582", "#FFFFFF"]],   // purple
  "presbyterian": [[2008, 9999, "#0060A9", "#FFFFFF"]],   // blue
  "princeton": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "providence": [[1985, 9999, "#000000", "#FFFFFF"]],   // black / white
  "purdue": [[1985, 9999, "#000000", "#CFB991"]],   // black / old gold
  "queens-nc": [[2023, 9999, "#00205B", "#FFFFFF"]],   // navy blue
  "quinnipiac": [[1999, 9999, "#0A2240", "#FFFFFF"]],   // navy
  "radford": [[1985, 9999, "#C2011B", "#FFFFFF"]],   // red / white
  "rhode-island": [[1985, 9999, "#68ABE8", "#FFFFFF"]],   // Keaney blue / white
  "rice": [[1985, 9999, "#00205B", "#C1C6C8"]],   // blue / gray
  "richmond": [[1985, 9999, "#000066", "#FFFFFF"]],   // blue
  "rider": [[1985, 9999, "#981E32", "#FFFFFF"]],   // cranberry / white
  "robert-morris": [[1985, 9999, "#001E41", "#FFFFFF"]],   // blue / white
  "rutgers": [[1985, 9999, "#CC0033", "#FFFFFF"]],   // scarlet
  "sacramento-state": [[1992, 9999, "#043927", "#C4B581"]],   // green / gold
  "sacred-heart": [[2000, 9999, "#CD1041", "#FFFFFF"]],   // red / white
  "saint-francis-pa": [[1985, 2026, "#BD1F25", "#FFFFFF"]],   // red / white
  "saint-josephs": [[1985, 9999, "#9E1B32", "#FFFFFF"]],   // crimson
  "saint-louis": [[1985, 9999, "#003DA5", "#FFFFFF"]],   // SLU blue / white
  "saint-marys-ca": [[1985, 9999, "#06315B", "#FFFFFF"]],   // navy
  "saint-peters": [[1985, 9999, "#003C71", "#FFFFFF"]],   // blue / white
  "sam-houston-state": [[1987, 9999, "#F56423", "#FFFFFF"]],   // orange / white
  "samford": [[1985, 9999, "#0C2340", "#FFFFFF"]],   // blue
  "san-diego": [[1985, 9999, "#003B70", "#FFFFFF"]],   // navy / white
  "san-diego-state": [[1985, 9999, "#C41230", "#000000"]],   // scarlet / black
  "san-francisco": [[1986, 9999, "#00543C", "#FFFFFF"]],   // green
  "san-jose-state": [[1985, 9999, "#0038A8", "#FFB81A"]],   // blue / white / gold
  "santa-clara": [[1985, 9999, "#862633", "#FFFFFF"]],   // maroon / white
  "savannah-state": [[2002, 2019, "#002294", "#FFFFFF"]],   // reflex blue
  "seattle": [[2009, 9999, "#AA0000", "#FFFFFF"]],   // red / white
  "seton-hall": [[1985, 9999, "#0060A9", "#FFFFFF"]],   // blue / white
  "siena": [[1985, 9999, "#006B54", "#FFFFFF"]],   // green
  "south-alabama": [[1985, 9999, "#00205B", "#BF0D3E"]],   // blue / white / red
  "south-carolina": [[1985, 9999, "#73000A", "#000000"]],   // garnet / black
  "south-carolina-state": [[1985, 9999, "#900028", "#FFFFFF"]],   // garnet
  "south-carolina-upstate": [[2008, 9999, "#00833E", "#FFFFFF"]],   // green / white
  "south-dakota": [[2009, 9999, "#AD0000", "#FFFFFF"]],   // red / white
  "south-dakota-state": [[2005, 9999, "#0032A0", "#FFFFFF"]],   // blue
  "south-florida": [[1985, 9999, "#006747", "#CFC493"]],   // green / gold
  "southeast-missouri-state": [[1992, 9999, "#CE1126", "#FFFFFF"]],   // red
  "southeastern-louisiana": [[1985, 9999, "#215732", "#FFFFFF"]],   // green
  "southern": [[1985, 9999, "#05356E", "#FFFFFF"]],   // 
  "southern-california": [[1985, 9999, "#9D2235", "#FFC72C"]],   // cardinal / gold
  "southern-illinois": [[1985, 9999, "#72253D", "#FFFFFF"]],   // maroon / white
  "southern-illinois-edwardsville": [[2009, 9999, "#D81E05", "#FFFFFF"]],   // red / white
  "southern-indiana": [[2023, 9999, "#002856", "#FFFFFF"]],   // red / white
  "southern-methodist": [[1985, 9999, "#CC0035", "#354CA1"]],   // red / blue
  "southern-mississippi": [[1985, 9999, "#000000", "#FFD046"]],   // black / gold
  "southern-utah": [[1989, 9999, "#E91D2D", "#FFFFFF"]],   // scarlet / white
  "st-bonaventure": [[1985, 9999, "#4E3227", "#FFFFFF"]],   // brown / white
  "st-francis-ny": [[1985, 2023, "#0038A8", "#FFFFFF"]],   // royal blue
  "st-johns-ny": [[1985, 9999, "#C3002F", "#FFFFFF"]],   // red / white
  "st-thomas-mn": [[2022, 9999, "#500878", "#FFFFFF"]],   // purple
  "stanford": [[1985, 9999, "#8C1515", "#FFFFFF"]],   // cardinal / white
  "stephen-f-austin": [[1987, 9999, "#5F259F", "#FFFFFF"]],   // purple / white
  "stetson": [[1985, 9999, "#006747", "#FFFFFF"]],   // hunter green / white
  "stonehill": [[2023, 9999, "#2F2975", "#FFFFFF"]],   // purple / white
  "stony-brook": [[2000, 9999, "#990000", "#FFFFFF"]],   // red
  "syracuse": [[1985, 9999, "#FF431B", "#000E54"]],   // orange, with navy as the second color
  "tarleton-state": [[2021, 9999, "#4F2D7F", "#FFFFFF"]],   // purple / white
  "temple": [[1985, 9999, "#990033", "#FFFFFF"]],   // cherry / white
  "tennessee": [[1985, 9999, "#FF8200", "#FFFFFF"]],   // orange / white
  "tennessee-martin": [[1993, 9999, "#0D223F", "#FFFFFF"]],   // navy blue / white
  "tennessee-state": [[1985, 9999, "#171796", "#FFFFFF"]],   // reflex blue / white
  "tennessee-tech": [[1985, 9999, "#4F2984", "#FFFFFF"]],   // purple
  "texas": [[1985, 9999, "#BF5700", "#FFFFFF"]],   // burnt orange / white
  "texas-am": [[1985, 9999, "#500000", "#FFFFFF"]],   // maroon / white
  "texas-am-commerce": [[2023, 9999, "#0A2846", "#FFFFFF"]],   // blue
  "texas-am-corpus-christi": [[2000, 9999, "#0067C5", "#FFFFFF"]],   // royal blue / white
  "texas-arlington": [[1985, 9999, "#0064B1", "#FFFFFF"]],   // royal blue / white
  "texas-christian": [[1985, 9999, "#4D1979", "#FFFFFF"]],   // purple / white
  "texas-el-paso": [[1985, 9999, "#041E42", "#FF8200"]],   // dark blue / orange / silver accent
  "texas-pan-american": [[1985, 9999, "#F05023", "#FFFFFF"]],   // orange
  "texas-san-antonio": [[1985, 9999, "#0B2240", "#E14504"]],   // navy blue / white / orange
  "texas-southern": [[1985, 9999, "#6F263D", "#FFFFFF"]],   // maroon
  "texas-state": [[1985, 9999, "#501214", "#6A5638"]],   // maroon / gold
  "texas-tech": [[1985, 9999, "#C30020", "#000000"]],   // scarlet / black
  "toledo": [[1985, 9999, "#0B2240", "#FFCD00"]],   // midnight blue / gold
  "towson": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "troy": [[1994, 9999, "#98002E", "#999999"]],   // cardinal / silver / black
  "tulane": [[1985, 9999, "#006548", "#3A8DDE"]],   // olive green / sky blue
  "tulsa": [[1985, 9999, "#003595", "#D0B787"]],   // royal blue / old gold / crimson
  "ucla": [[1985, 9999, "#2774AE", "#F2A900"]],   // blue / gold
  "utah": [[1985, 9999, "#BE0000", "#FFFFFF"]],   // red / white
  "utah-state": [[1985, 9999, "#00263A", "#8A8D8F"]],   // navy blue / white / pewter gray
  "utah-valley": [[2004, 9999, "#275D38", "#FFFFFF"]],   // green / white
  "utica": [[1985, 1987, "#0C223F", "#FFFFFF"]],   // navy
  "valparaiso": [[1985, 9999, "#5C3000", "#FFFFFF"]],   // brown
  "vanderbilt": [[1985, 9999, "#000000", "#CFAE70"]],   // black / gold
  "vermont": [[1985, 9999, "#005710", "#FFFFFF"]],   // green
  "villanova": [[1985, 9999, "#00205B", "#FFFFFF"]],   // navy blue / white
  "virginia": [[1985, 9999, "#232D4B", "#F84C1E"]],   // blue / orange
  "virginia-commonwealth": [[1985, 9999, "#000000", "#FFFFFF"]],   // black
  "virginia-military-institute": [[1985, 9999, "#AE122A", "#FFFFFF"]],   // red / white
  "virginia-tech": [[1985, 9999, "#861F41", "#E87722"]],   // Chicago maroon / burnt orange
  "wagner": [[1985, 9999, "#004331", "#FFFFFF"]],   // green / white
  "wake-forest": [[1985, 9999, "#2C2A29", "#CEB888"]],   // black / old gold
  "washington": [[1985, 9999, "#33006F", "#E8D3A2"]],   // purple / gold
  "washington-state": [[1985, 9999, "#981E32", "#53565A"]],   // crimson / gray
  "weber-state": [[1985, 9999, "#492365", "#FFFFFF"]],   // purple / white
  "west-florida": [[2027, 9999, "#0072CE", "#FFFFFF"]],   // royal blue
  "west-georgia": [[2025, 9999, "#0033A1", "#FFFFFF"]],   // blue
  "west-texas-am": [[1985, 1986, "#581818", "#FFFFFF"]],   // maroon / white
  "west-virginia": [[1985, 9999, "#002855", "#EAAA00"]],   // blue / gold
  "western-carolina": [[1985, 9999, "#592C88", "#FFFFFF"]],   // purple
  "western-illinois": [[1985, 9999, "#663399", "#FFFFFF"]],   // purple
  "western-kentucky": [[1985, 9999, "#B01E24", "#FFFFFF"]],   // red / white
  "western-michigan": [[1985, 9999, "#532E1F", "#F1C500"]],   // brown / gold
  "wichita-state": [[1985, 9999, "#27251F", "#FFFFFF"]],   // black
  "william-mary": [[1985, 9999, "#004E38", "#FFFFFF"]],   // green
  "winston-salem": [[2007, 2010, "#C8102E", "#FFFFFF"]],   // red / white
  "winthrop": [[1987, 9999, "#660000", "#FFFFFF"]],   // garnet
  "wisconsin": [[1985, 9999, "#C5050C", "#FFFFFF"]],   // cardinal / white
  "wofford": [[1996, 9999, "#282829", "#FFFFFF"]],   // black
  "wright-state": [[1988, 9999, "#046A38", "#FFFFFF"]],   // hunter green
  "wyoming": [[1985, 9999, "#492F24", "#FFC425"]],   // brown / gold
  "xavier": [[1985, 9999, "#0C2340", "#FFFFFF"]],   // navy blue / white
  "yale": [[1985, 9999, "#0A2240", "#FFFFFF"]],   // Yale blue / white
  "youngstown-state": [[1985, 9999, "#CE0E2D", "#FFFFFF"]],   // red / white
}, { confirmed: 2027 });
