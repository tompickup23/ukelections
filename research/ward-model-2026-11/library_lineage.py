"""Second review of the 51 open redraws, keyed to Commission report rows.

Reference units identify old wards, even if only part of a unit moved. Never
interpret an anchor as a whole-district transfer. Only 'counts' rows use the
elector column. Equal and largest are the weaker arms in REDRAWN_RESULTS.md.
"""
from collections import Counter


BASE = "https://www.lgbce.org.uk/sites/default/files/"
DOCUMENTS = {
    "canterbury": ["2024-02/political_groups.zip"],
    "cheshire-east": ["2025-05/local_authority.zip"],
    "east-riding-of-yorkshire": ["2025-02/political_groups_3.zip"],
    "middlesbrough": ["2024-07/middlesbrough_draft_recommendations_report.pdf",
                      "2024-07/local_authority_0.zip"],
    "somerset": ["2025-06/local_authority_0.zip", "2025-06/political_groups_1.zip"],
}

# Canterbury combines new district counts with the old areas, using the
# December consultation workbook. See submissions 1027076 and 1028296.
CANTERBURY = {
    1: ("104–110", "82–86", "Barton Estate CB5 and Ethelbert Road CWI5. Final proposal modifies Lansdown Road."),
    3: ("95–100", "81, 87–92", "Harbledown RCS8 joins Rough Common. London Road and Bishops Way come from Westgate."),
    6: ("43–49", "46–49", "Gorrell retained except Clare Road, now WT3. Use only the five new WG districts."),
    7: ("67–71", "54–69", "Both original Greenhill districts retained. Omit the part of Heron HH5 north of the old ward."),
    14: ("108–112", "81, 96, 101", "Northgate loses the area by St Johns. Brymore and Poets remain in Northgate."),
    17: ("108–110", "81–86, 96", "Former Barton districts along the A257. Omit Union Street. CB4 was split."),
    18: ("95–99", "87–92", "University joins St Stephens from Blean Forest. Exclude the mixed Station Road unit."),
    21: ("48–50", "50", "Clare Road moves east from Gorrell. Retain Kingsdown Park and Manor Road."),
    23: ("108–110", "96–100", "St Johns comes from Northgate. The Kingsmead Road boundary was retained."),
    24: ("106–110", "82–86, 97", "Thanington retained with Wincheap. Ethelbert Road goes to Barton."),
}

# Draft, final, arm, workbook references and qualification. For a retained
# subset the old unit counts cannot be applied, even if its origin is clear.
CHESHIRE = {
    4: ("123–125", "100, 110–112", "largest", "4EA1 4EB1 4EC1 4ED1 4EDT",
        "Whole Bollington units alone exceed half. Omit split 4EE1, Rainow and the Pott Shrigley component from this arm."),
    5: ("73–75", "70–76", "largest", "AST3 BRE1 BRE2 BRE3 BRE4 3FK6",
        "Brereton Rural remains the majority after the Bluebell Green and Dunkirk Farm transfer. COWT is the smaller Somerford component."),
    28: ("105–107", "96–100, 103", "counts", "4AA1 4AA2 4AA3 4AA4 4AAR 4AC1 4AE1",
         "Bollinbrook retained. Council section 4.28 and its response on Springwood support retaining Tytherington. Omit split 4EE1."),
}
RIDING = {
    2: ("82–85", "82–84", "equal", "WI WA PA",
        "Molescroft and northern Beverley. The revised line crosses the former St Mary's and Minster boundary. No street counts."),
    4: ("82–85", "71–73, 82–84", "largest", "PE PF PG PC PD",
        "Woodmansey and southern Minster remain together. Dunswell stays with Cottingham. The town split is unmeasured."),
    5: ("43–48", "40–43", "equal", "BD BE BF CD",
        "Bridlington Labour submission 1142516 plus Burstall Hill. Omit BC and changes around Easton Road."),
    6: ("43–48", "40–43", "origin", "CA CB CE CF",
        "North shore and Flamborough retained from Bridlington North. CC and CD move out. No votes assigned to split fragments."),
    7: ("44–48", "40–43", "counts", "DA DB DC DD DE DF DG CC",
        "Existing South and CC from Bridlington North, per submission 1142516. Omit the Easton Road addition."),
    8: ("70–74", "71–74", "counts", "EA EB EC ED GG",
        "Cottingham North town districts and Skidby. Omit Dunswell EE at the revised Sicey Lane boundary."),
    9: ("70–74", "71–74", "origin", "FA FB FC FD FE",
        "Retained Cottingham South. The Skidby and Dunswell adjustments concern the north. Register totals differ by ten."),
    13: ("75–81", "78–81", "counts", "GA GB GC GD GE GEA GH GI",
         "Brantingham, Ellerker, Elloughton-cum-Brough and South Cave are all from Dale. Omit parish adjustments around Welton."),
    20: ("53–55", "46–53", "counts", "IA ID IE IF IH IJ IK IL IM IO IQ IR IS IU BA BB BG",
         "Nafferton, Kilham and Skipsea with remaining coastal parishes and rural Bridlington after East Wolds. No urban BC."),
    24: ("75–81", "81", "largest", "UA UB UC UD UE UF UG",
         "North Ferriby, Swanland and Welton. Commission describes the retained ward subject to earlier parish adjustments."),
}

MIDDLESBROUGH = {
    1: ("original 65–67, further 29", "63", "counts", "LA LB LC",
        "Retain Acklam and omit the added streets from Kader. Outwood Academy and the football club returned."),
    2: ("original 68", "56, 60–62, 66", "counts", "DA DB DC",
        "Existing Ayresome renamed. Omit Stainsby Grange and Stainsby Hill Farm."),
    4: ("original 62–64", "64–65", "equal", "GC GD MA MBM",
        "Beechwood and the hospital area derive from Longlands & Beechwood, Easterside from Ladgate. No split at Keith Road."),
    5: ("further 11–12", "41–45", "counts", "HA HDM OAM",
        "Berwick Hills and Park End estates retained together. Omit the addition along Dorrien Crescent."),
    6: ("further 13–14", "41–45", "equal", "IA IC ID OC",
        "Netherfields from Park End & Beckfield joins Brambles and Thorntree. District and polling station codes changed."),
    7: ("original 70", "68", "origin", "AA AB AC AD AE",
        "Central minus the Breckon Hill area. The retained portion is all from Central."),
    8: ("original 54–55", "46–48", "origin", "RAM RBM RCM RDM",
        "Existing Coulby Newham expressly retained, matching the base count. Forecast differs."),
    10: ("further 28–29", "56–60, 63", "largest", "KA KB KC KD",
         "Brookfield retained. The Commission describes about 500 moving in from Trimdon and several streets moving out to Acklam."),
    13: ("original 70–71", "68", "equal", "GA GB AE",
         "Retained Longlands and Grove Hill plus part of Central around Breckon Hill. No count for that fragment."),
    14: ("original 49–53, further 15–21", "46–48", "largest", "NAM NBM NCM",
         "Marton Manor was placed in Marton West. Three original Marton East sites remain. Small changes at the Nunthorpe boundary."),
    15: ("further 15–20", "46–48", "equal", "SAM SBM SCM MBM MCM",
         "Marton Manor and Ladgate Woods from Ladgate join Marton West. Brass Castle Lane retained. No subdivision of Ladgate."),
    17: ("further 18–21", "46–48", "largest", "TAM TBM TCM",
         "Nunthorpe gains Grey Towers streets. Brass Castle Lane remains in Marton West and Low Gill View in Marton East."),
    18: ("further 13–14", "41–45", "equal", "HB HC IB OB",
         "Pallister Park, the Corpus Christi area and Priestfields. Different sides of Cargo Fleet Lane were regrouped."),
    20: ("further 28–29", "55–60", "origin", "JA JB JC",
         "Retained portion of old Trimdon after transfers of streets to Kader and farms to neighbouring wards."),
}

SOMERSET = {
    "Bridgwater Eastover": ("102–106", "98–99", "counts", "N-BAC N-BAD N-BAF",
        "Council scheme division 30 and confirmed Dunwear North, Dunwear South and Eastover areas. Exclude changed town centre margin."),
    "Bridgwater Hamp": ("107", "100, 107", "origin", "N-BAI N-BAM N-BBK",
        "Hamp, Westover 3 and Hamp Bridge in the submitted Hamp scheme all came from Bridgwater South."),
    "Bridgwater Kingsdown": ("102–106", "96–97", "equal", "N-BAG N-BAP1 N-BAP2",
        "Fairfax West and northern Sydenham linked with Kingsdown. Bridgwater Without divided between two divisions."),
    "Bridgwater Victoria & Chilton Trinity": ("108–111", "101–102", "largest", "N-BAJ N-BAO",
        "Victoria and Newtown core in Bridgwater West. Omit Chilton Trinity and changed margins around Wembdon Road."),
    "Brympton & Preston": ("217–220", "196–200", "equal", "S-ADY S-CMY1 S-CPAY",
        "Lufton and Houndstone in Brympton linked with Preston and Summerlands from Yeovil West. Omit any apportionment of Abbey Manor."),
    "Burnham-on-Sea North, Berrow & Brean": ("86–89", "88–92", "equal", "N-WEC N-WED N-WEG N-WEJ",
        "Berrow, Brean and Brue from Brent plus northern Burnham. No published counts for the revised town split."),
    "Frome East": ("44–46", "54–59", "largest", "E-CN E-CO E-CP",
        "Berkley Down is the named core, originally Frome East. Keep the Locks Hill decision and omit uncounted edge changes."),
    "Frome South": ("44–46", "54–59", "equal", "E-DF E-DG E-DH E-DY",
        "The Park area remains outside Central after the Keyford change. Selwood East joins from Frome East."),
    "Frome West": ("44–46", "54–59", "largest", "E-DB E-DC E-DZ E-CZ",
        "Oakfield, western Market area and Selwood West. No Nunney or rural extension. New Critchill line uncounted."),
    "Highbridge South": ("90–94", "88–90", "largest", "N-WEP N-WEQ",
        "Urban Highbridge core south of Burnham Road and Bristol Road. Omit Alstone, formerly Huntspill. WEQ was split."),
    "Mendip Hills": ("56–58", "67–68", "counts", "E-BA E-AX E-AZ E-AD E-AN E-AR E-AW E-AG E-AH",
        "Submission 1155426, adopted grouping north of Wells. St Cuthbert Out, Chewton Mendip, Litton, Priddy, Croscombe and Emborough."),
    "Yeovil Central": ("225–227", "203", "equal", "S-CDY2 S-CEY S-CFY S-CIY1 S-CIY3",
        "Submission 1155426, main scheme 91 on page 22. Crofton Park and Westland from Yeovil South join old "
        "Yeovil Central. The final area is larger. Exclude the separate South Somerset alternative."),
    "Yeovil North East": ("230–231", "206–208", "equal", "S-CRY1 S-CRY2 S-CSY2 S-BJY2 S-BJY3",
        "Eastern Yeovil Without plus both Mudford areas. Fairmead does not follow the former Lyde and Combe split exactly."),
    "Yeovil North West": ("230–231", "206–209", "equal", "S-AMY S-CQY1 S-CQY2 S-CPY4 S-ADAY",
        "Chilthorne Domer, Brimsmore and Merlin Woods. The Yeovil Without and Brympton boundaries were revised."),
}


def revisit(council, key, evidence, districts, previous, assigned):
    """Return old-ward weights and evidence tier, without apportioning a split."""
    if council == "canterbury":
        draft, final, why = CANTERBURY[key]
        if key == 7:
            # HGE3 has a changed footprint. Use the two original districts,
            # compared with the same register year in the final report.
            refs = "HGE1 HGE2"
            arm = "counts"
        else:
            if evidence["matched"] < 0.8 * evidence["consultation_total"]:
                raise ValueError(key)
            evidence.update(draft_paragraphs=draft, final_paragraphs=final, basis=why,
                            weighting="adopted areas", review=4, arm="counts",
                            input_ratio=evidence["matched"] / evidence["consultation_total"])
            return previous, False
    else:
        scheme = {"somerset": SOMERSET, "cheshire-east": CHESHIRE, "middlesbrough": MIDDLESBROUGH,
                  "east-riding-of-yorkshire": RIDING}[council]
        draft, final, arm, refs, why = scheme[key]
    units = refs.split()
    if len(set(units)) != len(units):
        raise ValueError(key)
    source = {}
    by_old = Counter()
    for unit in units:
        old, n, _ = districts[unit]
        if council == "somerset" and old == "Highbridge & Burnham-on-Sea South":
            old = "Highbridge & Burnham South"
        source[unit] = old
        by_old[old] += n
    evidence.update(review=4, draft_paragraphs=draft, final_paragraphs=final, basis=why,
                    arm=arm, reference_units=source)
    if arm == "counts":
        # Never reuse a counted district. The other arms only use references.
        if assigned.intersection(units):
            raise ValueError((key, assigned.intersection(units)))
        assigned.update(units)
        ratio = sum(by_old.values()) / evidence["electors"]
        if not .8 <= ratio <= 1:
            raise ValueError((key, by_old, evidence["electors"]))
        evidence.update(weighting="district counts", input_ratio=ratio, base_counts=dict(by_old))
        return by_old, False
    if arm == "origin":
        if len(by_old) != 1:
            raise ValueError(key)
        evidence["weighting"] = "retained origin"
        return Counter(by_old.keys()), False
    if arm == "equal":
        if len(by_old) < 2:
            raise ValueError(key)
        parents = Counter(by_old.keys())
    elif arm == "largest":
        # References are deliberately limited to the principal old ward.
        if len(by_old) != 1:
            raise ValueError((key, by_old))
        parents = Counter(by_old.keys())
    else:
        raise ValueError(arm)
    evidence["weighting"] = arm
    return parents, True
