"""Use named transfers and conservation of base electorates for model proxies.

These are inferences at old-ward level. No split polling district is assigned
an estimated percentage. A solution needs the documented neighbours as well
as the arithmetic. A balance does not prove the overlap of two boundaries.
"""
from collections import Counter

MIDDLE_NAMES = {
    4: ("original 62–64, 70–71", "63–65, 68", "Central loses only Breckon Hill. The Longlands remainder after Grove Hill joins Easterside from Ladgate. The final golf course change is reflected in the adopted total."),
    6: ("further 9–14", "39–45", "Netherfields OC joins retained Brambles and Thorntree. Boyds goes to North Ormesby and Town Farm to Pallister. Council appendix 2 and report paragraph 14 identify Netherfields."),
    10: ("further 28–29", "55–63", "The three streets to Acklam are its gain over old Acklam. Trimdon supplies the balance after the two farm changes. The register totals take precedence over the rounded narrative."),
    13: ("original 70–71", "68", "Only the Breckon Hill part of old Central joins retained Longlands and Grove Hill. The old Central total less its retained electorate isolates that contribution."),
    14: ("original 50–52, further 15–21", "46–48", "The Wickets and the area west of Stokesley Road leave for Marton West. Low Gill View stays in Marton East. No new origin."),
    15: ("original 50–52, further 15–21", "46–48, 65", "Old Marton West loses the Grey Towers streets and gains the western fringe of Marton East. Ladgate south of the division supplies the rest. Council appendix 2 describes both moves."),
    17: ("original 50, further 18–21", "46–48", "The Nunthorpe gain comes from the Grey Towers streets of old Marton West. Brass Castle Lane and Low Gill View did not move."),
    18: ("further 9–14", "39–45", "Priestfields OB, old Brambles west of Cargo Fleet Lane after Boyds, and the Pallister remainder. Dorrien Crescent follows further draft paragraph 12 and final paragraphs 39 and 45."),
}


def middlesbrough(districts, targets):
    # Council 2023 register, not the 2029 or 2030 projections.
    source = Counter()
    for ward, value, _ in districts.values():
        source[ward] += value
    if sum(source.values()) != sum(targets.values()) or len(source) != 20:
        raise ValueError("Middlesbrough register vintages differ")
    def old(code):
        return source[districts[code][0]]
    n = targets
    def check(val, expected, label):
        if val != expected:
            raise ValueError((label, val, expected))
    # The two old Park End districts together match the council's separate
    # Netherfields and Priestfields proposal. OC also matches the 36% shortfall
    # for a one-member Netherfields ward (further draft para 14).
    ob, oc = [districts[k][1] for k in ("OB", "OC")]
    check(ob + oc, 3255, "Council appendix 2")
    check(round(100*oc/(sum(x[2] for x in districts.values())/46)-100), -36, "Netherfields")
    boyds = n[16] - old("CA")
    brambles = n[6] - oc
    town_farm = old("IA") - brambles - boyds
    park_end = old("OAM") - ob - oc
    pallister = old("HA") - (n[5] - park_end)
    central = old("AA") - n[7]
    longlands = n[13] - central
    beechwood = old("GA") - longlands
    easterside = n[4] - beechwood
    grey_towers = n[17] - old("TAM")
    wickets = old("NAM") - n[14]
    acklam = n[1] - old("LA")
    trimdon = old("JA") - n[20] - (n[2] - old("DA")) - (n[19] - old("PAM"))
    # Include neighbours in this check even though the release only updates
    # the eight unresolved wards. Every old electorate is used exactly once.
    flow = {
        1: {"LA": old("LA"), "KA": acklam}, 2: {"DA": old("DA"), "JA": n[2]-old("DA")},
        3: {"BA": n[3]}, 4: {"GA": beechwood, "MA": easterside},
        5: {"HA": n[5]-park_end, "OAM": park_end}, 6: {"IA": brambles, "OC": oc},
        7: {"AA": n[7]}, 8: {"RAM": n[8]}, 9: {"QAM": n[9]},
        10: {"KA": old("KA")-acklam, "JA": trimdon}, 11: {"FA": n[11]}, 12: {"EA": n[12]},
        13: {"AA": central, "GA": longlands}, 14: {"NAM": n[14]},
        15: {"SAM": old("SAM")-grey_towers, "NAM": wickets, "MA": old("MA")-easterside},
        16: {"CA": old("CA"), "IA": boyds}, 17: {"TAM": old("TAM"), "SAM": grey_towers},
        18: {"HA": pallister, "IA": town_farm, "OB": ob},
        19: {"PAM": old("PAM"), "JA": n[19]-old("PAM")}, 20: {"JA": n[20]},
    }
    used = Counter()
    for i, row in flow.items():
        check(sum(row.values()), n[i], i)
        if min(row.values()) <= 0:
            raise ValueError(i)
        for k, v in row.items():
            used[districts[k][0]] += v
    check(used, source, "overuse")
    return {i: (flow[i], *notes) for i, notes in MIDDLE_NAMES.items()}


def balances(council, districts, table):
    n = {i: row[1] for i, row in table.items()}
    def total(codes, index=1):
        return sum(districts[k][index] for k in codes.split())
    if council == "middlesbrough":
        return middlesbrough(districts, n)
    if council == "cheshire-east":
        # Draft and final totals of both neighbours independently confirm
        # the same move in both columns. Only old Brereton Rural loses area.
        proposal = "3FK6 AST3 BRE1 BRE2 BRE3 BRE4 COWT"
        if (total(proposal), total(proposal, 2)) != (3760, 4532) or (
            3760 - n[5], 4532 - table[5][2]) != (n[16] - 8315, table[16][2] - 8494):
            raise ValueError("Brereton and Dane Valley")
        # Council sections 4.4 and 4.28, final report para 25. The two
        # registers differ by two in both years. Do not assign these two.
        core = "4EA1 4EB1 4EC1 4ED1 4EDT 4EE1 4FE2 4FF1 4AA1 4AA2 4AA3 4AA4 4AAR 4AC1 4AE1"
        if [total(core, j)-table[4][j]-table[28][j] for j in (1, 2)] != [2, 2]:
            raise ValueError("Bollington and Tytherington")
        return {
            4: ({"4EA1": n[4]-total("4FE2 4FF1"), "4FE2": total("4FE2"), "4FF1": total("4FF1")},
                "123–125", "25, 100, 108–112", "Pott Shrigley and Rainow enter whole. The rest is from old Bollington. Higher Hurdsfield leaves. The joint register with Tytherington differs by two in both years."),
            5: ({"BRE1": n[5]-total("COWT"), "COWT": total("COWT")}, "73–75", "70–76, 121",
                "COWT is the only Congleton West unit. Bluebell Green and Dunkirk Farm leave old Brereton Rural. The fall from the draft exactly matches the Dane Valley increase in both years.")}
    if council == "east-riding-of-yorkshire":
        # The Commission adopted 1142516 with two exceptions, both in the
        # old Central ward. CD is the sole North district moving to Central.
        if total("BD BE BF CD") != 7985 or total("BD BE BF CD", 2) != 8461:
            raise ValueError("Bridlington submission 1142516")
        if n[5]-total("CD") > total("BC BD BE BF") or (
                total("BD BE BF BC CD")-n[5] != total("BD BE BF BC CD", 2)-table[5][2]):
            raise ValueError("Bridlington growth")
        if (total("UA UB UC UD UE UF UG") - n[24] != total("UA UB UC UD UE UF UG", 2) - table[24][2]):
            raise ValueError("South Hunsley base and forecast differ")
        return {24: ({"UA": total("UA UB UC UD")}, "75–81", "81",
                     "Retain the North Ferriby and Swanland core. The governance review on printed pages 184 and 194 places NF-2 within this pair and identifies two properties at SW-1 to SW-5. Omit Welton altogether. Register comparison only."),
                5: ({"BD": n[5]-total("CD"), "CD": total("CD")}, "43–48", "40–43",
                    "Submission 1142516 moves CD from old North. Burstall Hill and Easton Road affect old Central. The remaining total comes from Central. The net adjustment agrees in both years.")}
    return {}


def apply_balance(evidence, row, districts, partial=False):
    flow, draft, final, finding = row
    # Codes below identify a source ward, not a claim that a district of
    # that size transferred. The unit counts are not used as transfer counts.
    weights = Counter()
    for code, value in flow.items():
        ward = districts[code][0]
        if ward == "Highbridge & Burnham-on-Sea South":
            ward = "Highbridge & Burnham South"
        weights[ward] += value
    known = sum(weights.values())
    if partial:
        evidence.update(input_ratio=known/evidence["electors"], omitted_electors=evidence["electors"]-known)
    if min(weights.values()) <= 0 or not ((.80 if partial else 1)*evidence["electors"] <= known <= evidence["electors"]):
        raise ValueError(finding)
    evidence.update(arm="balance", weighting="electorate balance", basis=finding,
                    draft_paragraphs=draft, final_paragraphs=final, scenario=False,
                    reference_units={k: districts[k][0] for k in flow}, inferred_counts=dict(weights),
                    prior_arm=evidence["arm"])
    return weights


def somerset(rows, totals):
    """Retain only supported contributions. Omit disputed margins from weights."""
    pd = {r["pd"]: r for r in rows}
    def total(codes):
        return sum(pd[k]["electors"] for k in codes.split())
    def parish(name):
        return sum(r["electors"] for r in rows if (r["parish"] or "").strip() == name)

    # The commission explicitly retained the Yeovil / Yeovil Without
    # parish boundary. Lyde and the western estates appear on the same
    # sides in council proposals 62/63 and submission 1155426, 95/96.
    east, west = "Yeovil North East", "Yeovil North West"
    merlin = totals[east] + totals[west] - sum(parish(k) for k in ("Mudford", "Chilthorne Domer", "Yeovil Without"))
    if not 0 < merlin <= total("S-ADAY") or parish("Mudford") != total("S-BJY2 S-BJY3"):
        raise ValueError("Check the Yeovil parish crosswalk")
    # Both proposals disagree on Combe. Omit it altogether on both sides.
    lyde = total("S-CRY1 S-CRY2")
    western = total("S-CPY4 S-CQY1 S-CQY2")
    if lyde + western + total("S-CSY1 S-CSY2") != parish("Yeovil Without"):
        raise ValueError("Check Yeovil Without")
    north = "Burnham-on-Sea North, Berrow & Brean"
    south = "Burnham-on-Sea South & Highbridge North"
    old_north = total("N-WEI N-WEJ N-WEK N-WEL N-WEM N-WEN")
    remainder = old_north - totals["Burnham-on-Sea Central"]
    # WEG and WEH are assigned to the southern area in both submissions,
    # but the consultation places Brue and Marine in the north. Do not
    # divide them. Limit use of the southern parent across both successors.
    high = "Highbridge South"
    old_south = total("N-WEO N-WEP N-WEQ N-WER")
    alstone = total("N-BCH")
    margin = total("N-BBV N-BBW N-BBX N-BCG N-BBA") - totals["Huntspill, Pawlett & Puriton"]
    unresolved = totals[south] + totals[high] - old_south - alstone
    if not 0 <= margin < unresolved <= total("N-WEG N-WEH"):
        raise ValueError("Check Burnham Without and West Huntspill")
    # Bridgwater Without is split between Bower and Kingsdown. Both
    # parts and the former Fairfax East have the same old origin.
    kingsdown = "Bridgwater Kingsdown"
    bower = totals["Bridgwater Bower"]
    east_pool = total("N-BAH N-BAP1 N-BAP2")
    sydenham = totals[kingsdown] - (east_pool-bower)
    if (parish("Bridgwater Without") != total("N-BAP1 N-BAP2") or
            not total("N-BAH") <= bower <= east_pool or
            not total("N-BAG") <= sydenham <= total("N-BAG N-BAD N-BAE N-BAF") - (totals["Bridgwater Eastover"] - total("N-BAC"))):
        raise ValueError("Check Eastover, Bower and Kingsdown together")
    return {
        kingsdown: ({"N-BAP1": east_pool-bower, "N-BAG": sydenham}, "102–106", "96–97",
                    "Bower takes East Bower and part of Bridgwater Without. The remainder of that pool joins northern Sydenham from North & Central. Submission 1152231 places Sydenham in BAD and BAG with nearby BAE and BAF, all from North & Central. No split within Bridgwater Without is estimated."),
        north: ({"N-WEC": parish("Berrow")+parish("Brean"), "N-WEJ": remainder}, "87–89", "84, 88–92",
                "Berrow and Brean plus the former Burnham North electorate after Central. Proposals 1153261 and 1155426 disagree on which district splits, but both come from the same old division. Omit the uncertain Burnham Without margin."),
        high: ({"N-WEP": totals[high]-alstone-margin, "N-BCH": alstone}, "90–93", "88–92",
               "Both submissions identify WEP and WEQ as the Highbridge origin. The Commission adds Alstone. Omit the discrepancy with the neighbouring Huntspill total. Reserve the previously counted part of the southern parent for Highbridge North."),
        east: ({"S-CRY1": lyde, "S-BJY2": total("S-BJY2"), "S-BJY3": total("S-BJY3")}, "230–231", "206–209, 248",
               "Council scheme 62 and main submission 1155426 scheme 95 agree on both Lyde districts and both Mudford districts. Exclude the contested Combe split."),
        west: ({"S-CPY4": western, "S-AMY": parish("Chilthorne Domer")+merlin}, "230–231", "206–210, 230, 248",
               "Council scheme 63 and main submission 1155426 scheme 96 agree on Summerlands and Brimsmore. Add Chilthorne Domer and the Brympton remainder across the pair. Exclude the contested Combe split."),
    }
