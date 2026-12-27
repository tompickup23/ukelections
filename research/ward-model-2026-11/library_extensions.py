"""Evidence for additional 2027 sensitivity inputs. Never allocate a split by area or name."""
from collections import Counter

import openpyxl

from common import sha256, read_json
from redrawn_leap import norm

# Whole districts only, transcribed from the council's V5 scheme, sections 4.1–48.
# Section 48 is combined with 41 per final paragraph 43. Never treat these
# proposals as the enacted boundary. The two exact matches are in DISTRICTS.
CHESHIRE = {
    1: "3DD1 3DF1 3DG1 3DH1",
    3: "1FH1 1FH6 1GK1 3EA1 3EL1 3EU6 3EV6 3EW6 3FH3 3FH4 3FH7",
    4: "4EA1 4EB1 4EC1 4ED1 4EDT 4FE2 4FF1",
    5: "3FK6 AST3 BRE1 BRE2 BRE3 BRE4 COWT",
    6: "3EB1 3ED1 3EF1 3EH6 3EJ6 3EJ7 3EN6 3EN7 3EP6 3EP7 3ES1 3FB7 3FB8 3FB9",
    7: "3CD1 3CN1 3CR1 3CS1 3DA1 3DA2 3DB1",
    8: "4GCT2 COB1 COB2 CON1 CON2 CON3 COS1 COS2 COS3 COS4",
    9: "4GCT CNW2 CNW3 COC2 COC3 COCT COW1 COW2 COW3 COW4",
    10: "1AC1 1AD1 1CE1 1DF1 1DF3 1DG1",
    11: "",
    12: "1AB1 1AE1 1AF1 1CB1 1CB2 1CC2",
    13: "1BD3 1DA1 1DB1 1DC1 1DE1",
    15: "1BA1 1BAR 1BB2 1BC1 1BD1 1BD2 1BF1 1DD1",
    16: "DAN1 DAN2 DAN3 DAN5 HCE1 HCE2 HCE3 HCE4",
    18: "4GC1 4GD1 4GE1 4GF6 4GJ6 4GN1 AST5 DAN4",
    19: "8EF1 8EG1 8EH1 8EJ1 8FK1 8FKT",
    20: "2GC1 2GC2 2GC3 2GD1",
    21: "3CA1 3CA2 3CC6 3CG1 3CK1 3CL1 3CLT 3CT1 3CV1",
    23: "1FJ1 1FJ4 3FJ2 3FJ3 3FJ5 3FJ6 3FJ7",
    24: "4BA1 4BA2 4BB1 4BB2 4BBR 4CD1 4CE1",
    27: "4BF2 4BFR 4CA1 4CAR 4CB1 4CBR 4GDT",
    28: "4AA1 4AA2 4AA3 4AA4 4AAR 4AC1 4AE1",
    29: "4AD1 4AD2 4AD3 4AF1 4AF2 4AF3 4BC1 4BD1 4BE1 4BF1 4GET",
    30: "BRET MIAA MIAB MIAC MIAE MIAF MIAG MIAH MIAJ",
    31: "3CB6 3CH1 3CJ1 3CM1 3CMR 3CO1 3CU1 3CU7 3DE1",
    32: "1NA0 1NA1 1NA2 1NA6 1NAC 3FAT 3FBT",
    33: "1FC1 1FC2 1FC6 1FCR 1NA3 1NA4 1NA5 1NAR",
    35: "4JC1 4JC2 4JD1 4JDR 4JE1 4JF1 4JG1 4JG2 4JH1",
    36: "4HE1 4HE2 4HF1 4HF2 4HF3 4JA1 4JB1",
    37: "SAE1 SAE3 SAEC SAN1 SAN2",
    38: "BRET2 SAN3 SAW1 SAW2 SAW3",
    39: "1FE1 1FET 1FET2 1GM1 1GM2 1GMR 1GMT",
    40: "4CC1 4GA1 4GG6 4GH6 4GK1 4GK6 4GL6 4GM6 4GO1",
    41: "1GF1 1GF1T 1GFR 1GG1 2GA6 2GB1 1GFT 1GG2 1GG3 1GH6 1GH7 1GH8 1GJ6 1GJ7 1GJ8 1GL6 1GN1 1GN6",
    42: "2GE1 SAW4 SAWT",
    43: "8EB1 8EC1 8ED1 8EE1 8FE1 8FF1",
    45: "8FA1 8FB1 8FBR 8FG1 8FH1 8FHR 8FJ1",
    46: "1FD1 1FD2 1FDC 1FDR 1FF1 1FFR 1FG1 1FG2",
    47: "3EC1 3EC2 3EC8 3EE1 3EET 3EG1 3EK6 3EK7 3EM6 3EO6 3EQ1 3ER6 3ER8 3ER9 3ET1 3FA5 3FA6 3FA7 3FH8 3FHT",
}
CE_URL = "https://www.cheshireeast.gov.uk/pdf/elections/electoral-review/cec-wardingproposalreport-v5-final-20240315.pdf"
CANT_URL = "https://haveyoursay.canterbury.gov.uk/52493/widgets/158997/documents/114459"
SOM_URL = "https://somersetcouncil.citizenspace.com/democratic-services/somerset-polling-districts-and-polling-places-2026/"
LGBCE = "https://www.lgbce.org.uk/sites/default/files/"
SUPPLEMENTS = {
    "middlesbrough": [
        "https://www.middlesbrough.gov.uk/elections/polling-districts-and-polling-places-review/",
        "https://moderngov.middlesbrough.gov.uk/documents/s27874/Appendix%2B3%2B-%2BProposed%2BPolling%2BStations.pdf",
        LGBCE + "2025-01/middlesbrough_further_draft_recommendations.pdf"],
    "east-riding-of-yorkshire": [LGBCE + "2025-02/east_riding_of_yorkshire_draft_recommendations_report_0.pdf"],
    "somerset": [SOM_URL, LGBCE + "2025-11/somersetdraftrecsreport251126.pdf"],
    "cheshire-east": [CE_URL, LGBCE + "2024-09/cheshire_east_draft_recommendations_report.pdf"],
    "canterbury": [CANT_URL, LGBCE + "2024-02/canterbury_draft_recs_report.pdf"],
}

# New polling district -> old polling district by published area descriptions.
# Codes were recycled. A repeated old code is allowed when two new descriptions
# refer to different parts of it. Only NEW electorate counts enter the weights.
CANT = {
    1: "CB1:CWI5 CB2:CB5",
    2: "HB1 HB2 HB3 HB4",
    3: "RBF1 RBF2:RCS8 RBF3:CWE3 RBF4 RBF5 RBF6 RBF7:CWE2",
    6: "WG1 WG2 WG3 WG4 WG5",
    7: "HGE1 HGE2",
    8: "HHA1:HWB1 HHA2:HWB2 HHA3:HH6 HHA4:HH1",
    9: "HHV1:HHB1 HHV2:HHB2 HHV3:HHB3",
    10: "HH1:HH2 HH2:HH3 HH3:HH4 HH4:HH5",
    14: "CN1 CN2", 15: "HR1:HR3",
    17: "CSM2:CB1 CSM3:CB2 CSM4:CB8 CSM5:CB7 CSM6:CB4 CSM7:CB3",
    18: "CSS1 CSS2 CSS3 CSS4",
    21: "WT1 WT2",
    22: "HW1:HR1 HW2:HR2 HW3:HHB4",
    23: "CWE2 CWE3:CWE4 CWE4:CWE5",
    24: "CWI1 CWI2 CWI3 CWI4",
}

# Alternatives without a measured intersection. Each entry identifies a core
# predecessor or a set to test with equal weights, plus the supporting locality.
MIDDLESBROUGH = {
    1: ("Acklam", "Acklam polling places, minor Kader transfer, final para 63"),
    2: ("Ayresome", "Three Ayresome venues, renamed Acklam North"),
    4: ("Longlands & Beechwood|Ladgate", "GC, GD and Easterside community hub"),
    5: ("Berwick Hills & Pallister|Park End & Beckfield", "HA, HD and OAM"),
    6: ("Brambles & Thorntree", "IA, IC and ID core, excludes Priory 16"),
    7: ("Central", "Three retained Central polling places"),
    8: ("Coulby Newham", "Retained sites, base electorate 6278"),
    10: ("Kader", "Four Kader sites, minor changes on Acklam boundary"),
    13: ("Longlands & Beechwood", "GA and GB, omits Breckon Hill"),
    14: ("Marton East", "Retained Marton East polling places"),
    15: ("Marton West", "Three retained sites, omits Marton Manor, final paras 47–48"),
    16: ("North Ormesby", "CA and CB, omits Kestrel"),
    17: ("Nunthorpe", "Retained Nunthorpe venues"),
    18: ("Berwick Hills & Pallister|Brambles & Thorntree|Park End & Beckfield", "HB, HC, IB and OB"),
    19: ("Stainton & Thornton", "Three retained venues"),
    20: ("Trimdon", "Three retained Trimdon polling places"),
}
RIDING = {
    2: ("St Mary's", "Northern Beverley core, cross-town changes, final paras 82–84"),
    4: ("Minster & Woodmansey", "Woodmansey and south Beverley, final paras 82–84"),
    5: ("Bridlington Central & Old Town", "Central town core, final paras 40–43"),
    6: ("Bridlington North", "Flamborough and north Bridlington, final paras 40–43"),
    7: ("Bridlington South", "Southern Bridlington core, final paras 40–43"),
    8: ("Cottingham North|Dale", "Cottingham North including Dunswell, plus Skidby GG, paras 71–74"),
    9: ("Cottingham South", "Southern Cottingham core, paras 71–74"),
    13: ("Dale", "Brantingham, Ellerker, Elloughton-cum-Brough, South Cave, para 80"),
    20: ("East Wolds & Coastal", "Nafferton, Kilham and Skipsea, paras 52–53"),
    24: ("South Hunsley", "Welton, Swanland and North Ferriby, parish adjustments, para 81"),
}
SOMERSET = {
    "Bridgwater Eastover": ("Bridgwater North & Central|Bridgwater East & Bawdrip", "Eastover and Dunwear North/South"),
    "Bridgwater Hamp": ("Bridgwater South", "Hamp N-BAI, omits Elmwood"),
    "Bridgwater Kingsdown": ("Bridgwater North & Central|Bridgwater East & Bawdrip", "Fairfax West and Bridgwater Without"),
    "Bridgwater Victoria & Chilton Trinity": ("Bridgwater West", "Victoria N-BAJ, omits Chilton Trinity"),
    "Brympton & Preston": ("Brympton|Yeovil West", "Brympton and Preston/Summerlands, final paras 196–200"),
    "Burnham-on-Sea North, Berrow & Brean": ("Burnham on Sea North|Brent", "Burnham North, Berrow and Brean"),
    "Frome East": ("Frome East", "Berkley Down E-CN to E-CP"),
    "Frome South": ("Frome West|Frome East", "Market and Park, Selwood East"),
    "Frome West": ("Frome West", "Oakfield and Selwood West"),
    "Highbridge South": ("Highbridge & Burnham South", "Highbridge N-WEP and N-WEQ, omits Alstone"),
    "Mendip Hills": ("Mendip Hills|Mendip West|Shepton Mallet", "Chewton Mendip, St Cuthbert Out and Croscombe"),
    "Yeovil Central": ("Yeovil Central|Yeovil South", "Commercial centre, draft para 225, final para 203. Town centre split uncertain"),
    "Yeovil North East": ("Yeovil East|Yeovil Central|Castle Cary", "Eastern Yeovil Without, Mudford Urban and Mudford, final paras 206–208"),
    "Yeovil North West": ("Yeovil West|Brympton", "Brimsmore, Merlin Woods and Chilthorne Domer, final paras 206–209"),
}


def alternatives(folder, store, council, table, districts, used, names):
    """Return method, inputs and evidence. No verified cover for these alternatives."""
    if council == "somerset":
        info = read_json(store / "redrawn_districts.json")[council]
        for name, (parents, detail) in SOMERSET.items():
            parts = [a + " " + b for a, b, target in info["listed"] if target == name]
            if not parts:
                raise ValueError(name)
            yield name, Counter(parents.split("|")), {"basis": detail, "new_units": parts,
                "electors": info["totals"][name]}, None
        return

    if council in ("middlesbrough", "east-riding-of-yorkshire"):
        rows = MIDDLESBROUGH if council == "middlesbrough" else RIDING
        for num, (parents, detail) in rows.items():
            yield names[num], Counter(parents.split("|")), {"basis": detail, "electors": table[num][1]}, num
        return

    if council == "canterbury":
        path = folder / "wards/cant.xlsx"
        if sha256(path) != "1777df3adc66d563fe56af54aec72f3f7044c831de6e81b7fc072cae93dbab3c":
            raise ValueError("Recheck Canterbury descriptions")
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        new = {x[1]: x for x in wb.worksheets[0].values if x[0]}
        old = {x[0]: x for x in wb.worksheets[2].values if x[0]}
        taken = set()
        for num, links in CANT.items():
            totals = Counter()
            pairs = {}
            for link in links.split():
                a, b = link.split(":") if ":" in link else (link, link)
                if a in taken or norm(new[a][0]) != norm(names[num]):
                    raise ValueError((a, new[a][0], names[num]))
                taken.add(a)
                pairs[a] = b
                totals[old[b][4]] += new[a][2]
            units = {k for k, x in new.items() if norm(x[0]) == norm(names[num])}
            n = sum(new[k][2] for k in units)
            evidence = {"basis": "Council polling district descriptions", "new_to_old": pairs,
                        "omitted": sorted(units - pairs.keys()), "matched": sum(totals.values()),
                        "consultation_total": n, "electors": table[num][1]}
            if sum(totals.values()) < .8*n:
                if len(totals) != 1:
                    raise ValueError(names[num])
                totals = Counter(totals.keys())
            else:
                evidence["weighting"] = "district descriptions"
            yield names[num], totals, evidence, num
        return

    if council != "cheshire-east":
        raise ValueError(council)
    for num, codes in CHESHIRE.items():
        units = codes.split()
        if len(set(units)) != len(units) or used.intersection(units):
            raise ValueError(names[num])
        used.update(units)
        totals = Counter()
        for code in units:
            parent, n, _ = districts[code]
            if n:
                totals[parent] += n
        _, n, future = table[num]
        actual = sum(totals.values())
        projected = sum(districts[k][2] for k in units)
        evidence = {"basis": "Council proposal 4." + str(num) + (" and 4.48" if num == 41 else ""),
                    "whole_districts": units, "proposal_base": actual, "proposal_projected": projected,
                    "electors": n, "projected": future}
        if num in (10, 11):
            # Shared pieces all come from one source. No district count is apportioned.
            shared = ["1CD1", "1CF1", "1DF2"]
            if {districts[k][0] for k in shared} != {"Crewe East"}:
                raise ValueError(names[num])
            totals = Counter(["Crewe East"])
            evidence["shared_origin_only"] = shared
        elif num in (4, 5):
            parent, count = totals.most_common(1)[0]
            if count <= n/2:
                raise ValueError(names[num])
            totals = Counter([parent])
        else:
            if not (.8*n <= actual <= 1.01*n and (num == 18 or .8*future <= projected <= 1.01*future)):
                raise ValueError(names[num])
            evidence["weighting"] = "council proposal"
        yield names[num], totals, evidence, num


# Draft paragraphs and the final decision. This separate tier requires adoption
# of the named scheme or specific evidence of a retained predecessor. Compare
# published counts across vintages only as a check, never to choose a ward.
DECISIONS = {
    "cheshire-east": {
        1: ("90–92", "89"), 3: ("40", "40"), 6: ("41–42", "40"),
        7: ("88–89", "93"), 8: ("80–84", "81"), 9: ("80–84", "81"),
        10: ("52", "58"), 11: ("52", "58"), 12: ("54–56", "51"),
        13: ("57–59", "59"), 15: ("57–59", "59"), 16: ("70–71", "69–70"),
        18: ("119–122", "94–95"), 19: ("93–94", "90"), 20: ("60–61", "62"),
        21: ("88–89", "83"), 23: ("64", "49"), 24: (None, "106"),
        27: (None, "106"), 29: (None, "103"), 30: ("76", "68"),
        31: ("88–89", "88"), 32: ("43–45", "44"), 33: ("46–47", "44"),
        35: ("99", "114"), 36: ("88–89", "93"), 37: ("65–66", "66"),
        38: ("67–68", "66"), 39: ("62–63", "45–46"), 40: ("121–122", "113"),
        41: ("40, 60–61", "41–43"), 42: ("69", "67"), 43: ("96–98", "90"),
        45: ("96–98", "90"), 46: ("62–63", "47–48"), 47: ("41–42", "40"),
    },
    "canterbury": {2: ("61–65", "52–53"), 8: ("73–77", "70–72"),
                   9: ("79–84", "54–69"), 10: ("73–77", "70–72"),
                   15: ("61–65", "66–69"), 22: ("79–84", "54–69")},
    "middlesbrough": {16: ("9–12", "43–45"), 19: (None, "52–55")},
}

# Only old whole units enter the denominator used for weights. These published
# split units are omitted, including Over Alderley, split in the final decision.
OMIT = {7: "3DC1", 8: "COC1", 9: "AST4 COC1", 18: "AST4", 36: "3DC1",
        37: "SAE2", 38: "SAE2 SAWR", 39: "1FE2", 42: "SAWR", 43: "8FC1",
        45: "8FC1", 46: "1FE2"}


def check_decision(council, number, evidence, districts, counts):
    """Confirm documentary support and record the denominator, including omissions."""
    if number not in DECISIONS.get(council, {}):
        return
    draft, final = DECISIONS[council][number]
    evidence.update(draft_paragraphs=draft, final_paragraphs=final)
    target = evidence["electors"]
    if council == "cheshire-east":
        evidence["omitted"] = OMIT.get(number, "").split()
        if number in (10, 11):
            evidence["basis"] += ". Remer Street adjustment within old Crewe East"
            evidence["weighting"] = "single origin"
            return
        known = evidence["proposal_base"]
        if number == 16:
            evidence["basis"] += ". Excludes the Bluebell Green and Dunkirk Farm transfer"
        if number == 18:
            evidence["basis"] += ". Excludes AST4 including forecast growth"
        if set(evidence["omitted"]) & set(evidence["whole_districts"]):
            raise ValueError(number)
        if number not in OMIT and number != 16:
            # Paragraph 25 explains geocoding differences. Check identical
            # absolute changes across both years, including their sign.
            if target-known != evidence["projected"]-evidence["proposal_projected"] or abs(target-known) > 15:
                raise ValueError(number)
        evidence["weighting"] = "adopted districts"
    elif council == "canterbury":
        if evidence["omitted"]:
            raise ValueError(number)
        known, target = evidence["matched"], evidence["consultation_total"]
        evidence["weighting"] = "adopted areas"
    else:
        units = ["CA", "CB"] if number == 16 else ["PAM", "PBM", "PCM"]
        if any(norm(districts[k][0]) != norm(next(iter(counts))) for k in units):
            raise ValueError(number)
        known = sum(districts[k][1] for k in units)
        evidence.update(whole_districts=units, matched=known, weighting="retained core")
        evidence["basis"] += ". Excludes " + ("Boyds" if number == 16 else "Stainsby Hall Farm")
    if not .80 <= known/target <= 1.005:
        raise ValueError((number, known, target))
    evidence["input_ratio"] = known/target
