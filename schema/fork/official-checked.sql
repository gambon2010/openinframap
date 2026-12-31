-- Fork: what was settled by hand of the official lists' entries (docs/plans/archive/official-sites.md,
-- step 6), by official number: kept across updates of the lists. Read by official-ties.sql.
--
--   verdict  place  it's an OpenStreetMap object (osm_id: n, w or r and its number)
--            new    a place the map doesn't have, at the list's position
--            clinic the same, for a hospital's entry that is no hospital (a day unit, a consultation)
--            none   not a place to show; why says so
DROP TABLE IF EXISTS official_checked CASCADE;
CREATE TABLE official_checked (
    source text NOT NULL,
    number text NOT NULL,
    verdict text NOT NULL CHECK (verdict IN ('place', 'new', 'clinic', 'none')),
    osm_id text,
    why text NOT NULL,
    PRIMARY KEY (source, number)
);

-- Hospitals.
INSERT INTO official_checked VALUES
    ('fr-finess', '010010163', 'none', NULL, 'a laboratory of a hospital''s'), -- CHMS - SITE BELLEY LABORATOIRE DE BIOLOGIE MEDICALE, BELLEY
    ('fr-finess', '020003877', 'new', NULL, 'nothing of it on the map around'), -- SSR CH LAON, LAON
    ('fr-finess', '020004156', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE TEMPS DE VIE SAINT-QUENTIN, ST QUENTIN
    ('fr-finess', '020005476', 'new', NULL, 'nothing of it on the map around'), -- USLD CH LAON, LAON
    ('fr-finess', '020009684', 'new', NULL, 'nothing of it on the map around'), -- USLD MSB BOHAIN-EN-VERMANDOIS, BOHAIN EN VERMANDOIS
    ('fr-finess', '020010310', 'new', NULL, 'nothing of it on the map around'), -- SSR AURORE BUCY-LE-LONG, BUCY LE LONG
    ('fr-finess', '030000160', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER SPECIALISE D'AINAY LE CHATEAU, AINAY LE CHATEAU
    ('fr-finess', '030001234', 'new', NULL, 'nothing of it on the map around'), -- USLD D'AINAY LE CHATEAU, AINAY LE CHATEAU
    ('fr-finess', '030007835', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MAISON COMMUNAUTAIRE, MOULINS
    ('fr-finess', '030007850', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE SOINS POST-AIGUS ADULTE, MOULINS
    ('fr-finess', '030783989', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE PEDOPSYCHIATRIE JEAN BILLAUD, MONTLUCON CEDEX
    ('fr-finess', '040000069', 'place', 'w680874481', 'Hôpital Saint-Michel, 185 m away'), -- CHI MANOSQUE SITE FORCALQUIER, FORCALQUIER
    ('fr-finess', '050000991', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MEDICAL CHANT'OURS, BRIANCON CEDEX
    ('fr-finess', '050003748', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- PSY IJ LE CORTO MALTESE GAP, GAP
    ('fr-finess', '050005701', 'place', 'w671782391', 'Centre hospitalier Buëch-Durance, 73 m away'), -- SLD CH BUECH DURANCE LARAGNE, LARAGNE MONTEGLIN
    ('fr-finess', '050005958', 'place', 'w1092704745', 'EHPAD Le Chalet du Soleil, 44 m away'), -- CENTRE HOSPITALIER DE BRIANCON SLD, BRIANCON CEDEX
    ('fr-finess', '060000296', 'new', NULL, 'nothing of it on the map around'), -- CTRE READAPT FONCT AFF PULM ET CARDIA LA MAISON DU MINEUR, VENCE
    ('fr-finess', '060000411', 'new', NULL, 'nothing of it on the map around'), -- CH DU PAYS DE LA ROUDOULE PUGET THENIERS, PUGET THENIERS
    ('fr-finess', '060004918', 'new', NULL, 'nothing of it on the map around'), -- CHU DE NICE UNITE DE LONG SEJOUR DE TENDE, TENDE
    ('fr-finess', '060029634', 'none', NULL, 'a legal body or head office, no place of care'), -- GCS SANIPSY, NICE
    ('fr-finess', '060030335', 'new', NULL, 'nothing of it on the map around'), -- SLD LE MERIDIEN, NICE
    ('fr-finess', '060034337', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE LA RIVIERA, NICE
    ('fr-finess', '060780186', 'place', 'n7687399949', 'EHPAD Les Lauriers Roses, 65 m away'), -- LES LAURIERS ROSES, LEVENS
    ('fr-finess', '060780277', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SAINTE BRIGITTE, GRASSE
    ('fr-finess', '060781200', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SAINT ANTOINE KANTYS CENTRE, NICE CEDEX 1
    ('fr-finess', '060790862', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE LE CALME, CABRIS
    ('fr-finess', '060791746', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE L'ESTAGNOL, ANTIBES
    ('fr-finess', '080000136', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE LA POINTE, REVIN
    ('fr-finess', '080000250', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION FONCTIONNELLE POUR ADULTES, CHARLEVILLE MEZIERES CEDEX
    ('fr-finess', '080000268', 'new', NULL, 'nothing of it on the map around'), -- SOINS DE SUITE SAINT JULIEN, CHARLEVILLE MEZIERES CEDEX
    ('fr-finess', '080005960', 'place', 'n7617929073', 'Ehpad du CH, 69 m away'), -- CENTRE DE SANTE MANCHESTER SERVICE DE LONG SEJOUR, CHARLEVILLE MEZIERES
    ('fr-finess', '080010259', 'none', NULL, 'a legal body or head office, no place of care'), -- GCS TERRITORIAL ARDENNE NORD ET SIEGE, CHARLEVILLE MEZIERES
    ('fr-finess', '080010523', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DU PARC, CHARLEVILLE MEZIERES CEDEX
    ('fr-finess', '080011265', 'none', NULL, 'care at home, no place to go to'), -- GCS ES HAD ARDENNES SITE CHARLEVILLE, CHARLEVILLE MEZIERES
    ('fr-finess', '090004474', 'place', 'w300873098', 'EHPAD de Belissen, 52 m away'), -- USLD BELLISSEN CHIVA, FOIX
    ('fr-finess', '100005404', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE POST CURE, TROYES
    ('fr-finess', '100009182', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE PSYCHIATRIQUE DE L'AUBE, TROYES
    ('fr-finess', '100010362', 'new', NULL, 'nothing of it on the map around'), -- GCS PATCS CRRF COS PASTEUR 1, TROYES
    ('fr-finess', '100010545', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE KORIAN, ST ANDRE LES VERGERS
    ('fr-finess', '100013002', 'none', NULL, 'a legal body or head office, no place of care'), -- GROUPEMENT DE COOPERATION SANITAIRE PAYS DE SEINE, ROMILLY SUR SEINE
    ('fr-finess', '100013010', 'none', NULL, 'a legal body or head office, no place of care'), -- GROUPEMENT DE COOPERATION SANITAIRE PAYS DE SEINE, ROMILLY SUR SEINE
    ('fr-finess', '110785383', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE READAPTATION ET DE POST CURE LEON CASSAN LIMOUX, LIMOUX
    ('fr-finess', '120004759', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SAINTE MARIE BOURRAN RODEZ CHS STE MARIE, RODEZ
    ('fr-finess', '120780143', 'new', NULL, 'nothing of it on the map around'), -- CENTRE SOINS DE SUITE ET READAPTION LES TILLEULS CEIGNAC, CALMONT
    ('fr-finess', '130012719', 'place', 'w705697022', 'Centre de Sibourg, 50 m away'), -- CENTRE DE SIBOURG USLD, AIX EN PROVENCE
    ('fr-finess', '130046097', 'place', 'w593477193', 'Clinique Monticelli-Vélodrome, 20 m away'), -- CLINIQUE PROVENCE VELODROME, MARSEILLE
    ('fr-finess', '130058019', 'none', NULL, 'a legal body or head office, no place of care'), -- GCS ORU PACA, MARSEILLE
    ('fr-finess', '130782097', 'place', 'w705697022', 'Centre de Sibourg, 50 m away'), -- CENTRE DE SIBOURG, AIX EN PROVENCE
    ('fr-finess', '130782493', 'new', NULL, 'nothing of it on the map around'), -- SSR CLINIQUE SAINT LAURENT, ROQUEVAIRE
    ('fr-finess', '130808843', 'new', NULL, 'nothing of it on the map around'), -- USLD MARCEL PAGNOL, MARSEILLE
    ('fr-finess', '130810005', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CSST ESPACE PUGET BIS, MARSEILLE
    ('fr-finess', '140002445', 'new', NULL, 'nothing of it on the map around'), -- SITE HENRY DUNANT - CH BAYEUX, BAYEUX CEDEX
    ('fr-finess', '140030891', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- UNITE RADIOTHERAPIE EXTERNE CFB, HEROUVILLE ST CLAIR
    ('fr-finess', '150000149', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER PIERRE RAYNAL, CHAUDES AIGUES
    ('fr-finess', '150004182', 'none', NULL, 'a prison''s care unit'), -- USN1 MAISON D'ARRET D'AURILLAC, AURILLAC
    ('fr-finess', '160007985', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- FOYER EN RESEAU, ANGOULEME
    ('fr-finess', '160016374', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- SMR ANTENNE CRBVTA, ANGOULEME
    ('fr-finess', '170780662', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE L'ATLANTIQUE, PUILBOREAU
    ('fr-finess', '170780803', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION D'OLERON, ST TROJAN LES BAINS
    ('fr-finess', '170784086', 'new', NULL, 'nothing of it on the map around'), -- ETABLISSEMENT THERAPEUTIQUE ADO, PONS
    ('fr-finess', '180000184', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER SPECIALISE EN PSYCHIATRIE, CHEZAL BENOIT
    ('fr-finess', '180011579', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOPITAL JOUR ADULTES GUSTAVE FERRIE, BOURGES
    ('fr-finess', '190005199', 'none', NULL, 'an office, a school or a call centre'), -- UNITE SCOLAIRE THERAPEUTIQUE DU C.H. BRIVE, BRIVE LA GAILLARDE
    ('fr-finess', '190005975', 'new', NULL, 'nothing of it on the map around'), -- UNITÉ DE SOINS LE CANTOU, MERLINES
    ('fr-finess', '210006938', 'none', NULL, 'a laboratory of a hospital''s'), -- POLE DE BIOLOGIE  CHU DIJON, DIJON
    ('fr-finess', '210010443', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SOINS DE SUITE ET DE READAPTATION, DIJON
    ('fr-finess', '210012464', 'none', NULL, 'a laboratory of a hospital''s'), -- LABORATOIRE MÉDICAL, THOREY EN PLAINE
    ('fr-finess', '210015236', 'place', 'n1870053612', 'Hôpital Local de Saulieu, 33 m away'), -- CMP SITE CH HCO SAULIEU, SAULIEU
    ('fr-finess', '210780144', 'new', NULL, 'nothing of it on the map around'), -- COS DIVIO, DIJON
    ('fr-finess', '210983474', 'place', 'n7515008089', 'Ehpad des Hospices Civils de Beaune, 89 m away'), -- UNITE DE SOINS DE LONGUE DUREE CH ARNAY-LE-DUC, ARNAY LE DUC
    ('fr-finess', '210987574', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER ARNAY LE DUC, ARNAY LE DUC
    ('fr-finess', '220000475', 'new', NULL, 'nothing of it on the map around'), -- CENTRE SOINS DE SUITE LES CHATELETS, PLOUFRAGAN
    ('fr-finess', '220005029', 'place', 'n13008723514', 'CRP Saint-Brieuc - Fondation St Jean de Dieu, 42 m away'), -- CENTRE DE RÉABILITATION PSYCHO SOCIAL SAINT BRIEUC, ST BRIEUC
    ('fr-finess', '220014708', 'new', NULL, 'nothing of it on the map around'), -- CENTRE CSMRA L AVANCEE DE ST BRIEUC, ST BRIEUC
    ('fr-finess', '220019061', 'new', NULL, 'nothing of it on the map around'), -- SSR GERIATRIQUE, ST BRIEUC
    ('fr-finess', '220020747', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CRP Psychiatrie Personne âgée Saint Brieuc , Saint-Brieuc
    ('fr-finess', '240000307', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MEDICAL LE CHATEAU DE BASSY, ST MEDARD DE MUSSIDAN
    ('fr-finess', '240000646', 'new', NULL, 'nothing of it on the map around'), -- MAISON DE SANTE POUR MALADIES MENTALES FONDATION JOHN BOST, LA FORCE
    ('fr-finess', '240008318', 'place', 'w1441818276', 'Le Verger des Balans, 58 m away'), -- SMR LE VERGER DES BALANS, ANNESSE ET BEAULIEU
    ('fr-finess', '250007234', 'new', NULL, 'nothing of it on the map around'), -- USLD PONTARLIER, DOUBS
    ('fr-finess', '250016003', 'new', NULL, 'nothing of it on the map around'), -- CTR RÉADAPTATION CARDIO-PNEUMO DE F C LES HAUTS DE CHAZAL, FRANOIS
    ('fr-finess', '250016169', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHS ST REMY ET NORD FRANCHE COMTE CPG VALENTIGNEY, VALENTIGNEY
    ('fr-finess', '250022290', 'new', NULL, 'nothing of it on the map around'), -- LA ROSE DES VENTS, BESANCON
    ('fr-finess', '250022704', 'new', NULL, 'nothing of it on the map around'), -- CENTRE RÉADAPTATION CARDIO-PNEUMO DE F C LES HAUTS DE CHAZAL, FRANOIS
    ('fr-finess', '260000195', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE PNEUMOLOGIE LES RIEUX, NYONS
    ('fr-finess', '260003363', 'new', NULL, 'nothing of it on the map around'), -- UNITE DE SOINS DE LONGUE DUREE LES FONTGERES, NYONS
    ('fr-finess', '260021795', 'new', NULL, 'nothing of it on the map around'), -- SSR LE SAFRAN LADAPT - VALENCE, VALENCE
    ('fr-finess', '260024286', 'new', NULL, 'nothing of it on the map around'), -- CH DE VALENCE - SMR GERIATRIE, VALENCE
    ('fr-finess', '270000342', 'new', NULL, 'nothing of it on the map around'), -- INSTITUT MEDICAL SPECIALISE DE L'EURE, LOUVIERS
    ('fr-finess', '270000870', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE LES BRUYERES, BROSVILLE
    ('fr-finess', '270007479', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOP JOUR ENFANTS VERNON NH NAVARRE, VERNON
    ('fr-finess', '270009327', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOP JOUR ADULTES LOUVIERS NH NAVARRE, LOUVIERS
    ('fr-finess', '270015548', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOP JOUR ENFANTS BERNAY NH NAVARRE, BERNAY
    ('fr-finess', '270024540', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOP JOUR ADULTES EVREUX SANCY NH NAVARRE, Évreux
    ('fr-finess', '270026107', 'place', 'n7647018576', 'Ehpad Saint-Michel, 80 m away'), -- UNITE DE SOINS DE LONGUE DUREE CH EURE SEINE, EVREUX
    ('fr-finess', '280000449', 'new', NULL, 'nothing of it on the map around'), -- INSTITUT MEDICAL SPECIALISE D'EURE ET LOIR, VERNOUILLET
    ('fr-finess', '280000696', 'new', NULL, 'nothing of it on the map around'), -- CH CHARTRES - VAL DE L'EURE, CHARTRES
    ('fr-finess', '280006263', 'new', NULL, 'nothing of it on the map around'), -- CH HENRI EY-SITE MORANCEZ, MORANCEZ
    ('fr-finess', '290000686', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SOINS DE SUITE DE LA RESIDENCE DE KERAMPIR, BOHARS
    ('fr-finess', '290006121', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- FOYER DE POST-CURE PSYCHIATRIQUE AN AVEL VOR, BREST
    ('fr-finess', '290016922', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CMP-CATTG-INFANTO-JUVENILE QUIMPERLE, QUIMPERLE
    ('fr-finess', '290024082', 'place', 'n11961336512', 'Centre hospitalier de Lesneven, 42 m away'), -- HOPITAL DE JOUR TY GUEN - LESNEVEN, LESNEVEN
    ('fr-finess', '290025147', 'place', 'w801532631', 'Résidence Ty Glazik, 39 m away'), -- RESIDENCE  DE LONG SEJOUR TY GLAZIK, QUIMPER
    ('fr-finess', '290037548', 'place', 'n7546140668', 'Maison Saint-Joseph, 66 m away'), -- MAISON SAINT JOSEPH, QUIMPERLE
    ('fr-finess', '2A0005484', 'none', NULL, 'a prison''s care unit'), -- U.S.M.P DE LA MAISON D'ARRÊT D'AJACCIO, AJACCIO
    ('fr-finess', '300000478', 'place', 'w361460646', 'Centre hospitalier Les Châtaigniers, 159 m away'), -- CH LES CHATAIGNIERS PONTEILS (HOP PROXIMITE), PONTEILS ET BRESIS
    ('fr-finess', '300002128', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHATEAU DE COULORGUES BAGNOLS SUR CEZE, BAGNOLS SUR CEZE
    ('fr-finess', '300012358', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MEDICAL L'EGREGORE UGECAM (EX SSR LES JARDINS ANDUZE), CAVEIRAC
    ('fr-finess', '300023231', 'none', NULL, 'care at home, no place to go to'), -- SOINS A DOMICILE ADULTE CALVAS NIMES, NIMES
    ('fr-finess', '300786274', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- INSTITUT REGIONAL POUR LA REINSERTION AVEUGLES ET MAL VOYANT, NIMES
    ('fr-finess', '310000013', 'place', 'n6307855991', 'Centre de Convalescence et Gérontologie, 59 m away'), -- LES HOPITAUX DE LUCHON CENTRE CONVALESCENCE ET GERONTOLOGIE, BAGNERES DE LUCHON
    ('fr-finess', '310014329', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- SMR DEFICIENTS VISUELS ET BASSE VISION A MATHIS, ST GAUDENS
    ('fr-finess', '310018650', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- SECTORISATION PSYCHIATRIQUE DU NEBOUZAN ASEI, ST GAUDENS
    ('fr-finess', '310020938', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SMR VAL DE SAUNE (EX CL DE QUINT FONSEGRIVES), QUINT FONSEGRIVES
    ('fr-finess', '310023007', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE LA RECOUVRANCE FRONTON, FRONTON
    ('fr-finess', '310032537', 'none', NULL, 'a hospital''s pharmacy, stores or sterilisation'), -- PHARMACIE LOGIPHARMA CHU TOULOUSE, CUGNAUX
    ('fr-finess', '310781083', 'new', NULL, 'nothing of it on the map around'), -- CENTRE PIERRE HANZEL, RIEUX VOLVESTRE
    ('fr-finess', '310781125', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SAINT ROCH, FRONTON
    ('fr-finess', '310781422', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION FONCTIONNELLE PAUL DOTTIN, RAMONVILLE ST AGNE
    ('fr-finess', '310782347', 'place', 'r2904193', 'Institut Universitaire du Cancer de Toulouse - Oncopole, 64 m away'), -- ONCOPOLE CLAUDIUS REGAUD TOULOUSE, TOULOUSE CEDEX 9
    ('fr-finess', '310787304', 'place', 'w25534637', 'Hôpital Purpan, 39 m away'), -- CLINIQUE ADOLESCENCE VILLA (EX CASSELARDIT VILLA ANCELY), TOULOUSE CEDEX 9
    ('fr-finess', '310787965', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE REEDUCATION FONCTIONNELLE DU MIRAIL, TOULOUSE
    ('fr-finess', '310792874', 'new', NULL, 'nothing of it on the map around'), -- SMR ANDRE BOUSQUAIROL (EX POUPONNIERE), VILLENEUVE TOLOSANE
    ('fr-finess', '310794573', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CESPA ADULTE SOINS SANS CONSENTEMENT AUZEVILLE TOLOSANE, AUZEVILLE TOLOSANE
    ('fr-finess', '310795463', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE POST CURE APRES TOULOUSE, TOULOUSE
    ('fr-finess', '330000217', 'new', NULL, 'nothing of it on the map around'), -- MAISON DE SANTE MARIE GALENE ASSOC DES DAMES DU CALVAIRE, BORDEAUX
    ('fr-finess', '330005182', 'place', 'n7398139080', 'EHPAD du Centre de soins de Podensac, 93 m away'), -- USLD DE L'ESPASS DE PODENSAC, PODENSAC
    ('fr-finess', '330060658', 'place', 'w197926773', 'Centre hospitalier de Libourne, 58 m away'), -- GCS CLINIQUE CHIRURGICALE LIBOURNAIS, LIBOURNE
    ('fr-finess', '330061151', 'place', 'w197926773', 'Centre hospitalier de Libourne, 58 m away'), -- GCS CLINIQUE CHIRURGICALE DU LIBOURNAIS - ET SIEGE, LIBOURNE
    ('fr-finess', '330780297', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE  ANOUSTE, BORDEAUX
    ('fr-finess', '330780768', 'place', 'w191761266', 'Maison de Repos l''Ajoncière, 306 m away'), -- MAISON DE REPOS L'AJONCIERE, CANEJAN
    ('fr-finess', '330780784', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MONTALIER - POLE DE SOINS SAINT-SELVE, ST SELVE
    ('fr-finess', '330781121', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE MEDECINE PHYSIQUE ET DE READAPTATION CHATEAU RAUZE, CENAC
    ('fr-finess', '330781170', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE READAPTATION RENOVATION FOYER PASTEUR, BORDEAUX
    ('fr-finess', '330781188', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE REHABILITATION PSYCHO-SOCIALE - CRPS, BRUGES
    ('fr-finess', '330781626', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE SOINS DE SUITE ROSE DES SABLES, LE TEICH
    ('fr-finess', '330782400', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MONTALIER - UNITE DE SOINS DES GANTS, BORDEAUX
    ('fr-finess', '330783960', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CSM MGEN-ACTION SANITAIRE ET SOCIALE., BORDEAUX
    ('fr-finess', '330783978', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MONTALIER - UNITE DE SOINS MARC BLANC, BORDEAUX
    ('fr-finess', '330791641', 'new', NULL, 'nothing of it on the map around'), -- EHPAD - UNITE DE SOINS DE LONGUE DUREE LES ARBOUSIERS, LA TESTE DE BUCH
    ('fr-finess', '330792565', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- SERVICE DU SOIR S.H.M.A., BORDEAUX
    ('fr-finess', '330803032', 'place', 'n1697684372', 'Hôpital Saint-Antoine, 71 m away'), -- CHS CADILLAC - SITE BAZAS, BAZAS
    ('fr-finess', '340028422', 'none', NULL, 'a hospital''s pharmacy, stores or sterilisation'), -- PHARMACIE EUROMEDECINE CHU MONTPELLIER, GRABELS
    ('fr-finess', '340032028', 'none', NULL, 'care at home, no place to go to'), -- HAD HBT SETE, SETE CEDEX
    ('fr-finess', '350002754', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE RÉADAPTATION ESCALE THÉBAUDAIS, RENNES
    ('fr-finess', '350006839', 'place', 'w264758108', 'Centre Hospitalier Guillaume Régnier, 129 m away'), -- CHGR SITE DU BOIS PERRIN, RENNES
    ('fr-finess', '350006847', 'place', 'w264758108', 'Centre Hospitalier Guillaume Régnier, 180 m away'), -- C. H. S. - ECOLE BOIS PERRIN, RENNES
    ('fr-finess', '350008579', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION DU PATIS FRAUX, VERN SUR SEICHE
    ('fr-finess', '350044244', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE THERAPEUTIQUE ENFANTS ADOLESCENTS, VITRE
    ('fr-finess', '350051199', 'new', NULL, 'nothing of it on the map around'), -- CH REDON SITE UNITÉ D'HOSPITALISATION LANRUA, REDON
    ('fr-finess', '350055265', 'place', 'w1281150823', 'Centre de Santé Mentale Yves Pelicier, 123 m away'), -- GHRE - CENTRE SANTE MENTALE Y.PELICIER, ST MALO
    ('fr-finess', '360000327', 'new', NULL, 'nothing of it on the map around'), -- CH CHATEAUROUX SITE GIREUGNE-ST MAUR, ST MAUR
    ('fr-finess', '360006399', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- PSYCHIATRIE INFANTO-JUVENILE - HOSPITALISATION DE JOUR, ISSOUDUN
    ('fr-finess', '370000515', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE CONVALESCENTS ET DE CHRONIQUES L'ERMITAGE DU CHRU, TOURS CEDEX 2
    ('fr-finess', '370002628', 'place', 'n8441146279', 'Centre Médico-Psychologique enfants adolescents "La Charpraie", 43 m away'), -- HJ ENFANTS CH CHINON, CHAMBRAY LES TOURS
    ('fr-finess', '370005050', 'place', 'w63374179', 'CPU C - Clinique Psychiatrique Universitaire, 34 m away'), -- CLINIQUE PSYCHIATRIQUE UNIVERSITAIRE CHRU TOURS, ST CYR SUR LOIRE CEDEX
    ('fr-finess', '370014474', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- UDM SAINT GATIEN, TOURS
    ('fr-finess', '370017329', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE ACTIVITES THERAPEUTIQUES ET TEMPS DE GROUPE ADULTES, CHATEAU RENAULT
    ('fr-finess', '380005918', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE LES GRANGES, ECHIROLLES
    ('fr-finess', '380024257', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- PSYPRO GRENOBLE, SEYSSINS
    ('fr-finess', '380781138', 'new', NULL, 'nothing of it on the map around'), -- ORSAC SMR DU NORD-ISERE - SITE DE VIRIEU, VAL DE VIRIEU
    ('fr-finess', '380785840', 'place', 'n7470754479', 'EHPAD Jean Moulin, 60 m away'), -- USLD JEAN MOULIN DU CH DE BOURGOIN, BOURGOIN JALLIEU
    ('fr-finess', '380802728', 'place', 'n12498177954', 'EHPAD Les Jardins de Coublevie, 136 m away'), -- USLD LES JARDINS DE COUBLEVIE - CHU DE GRENOBLE ALPES, COUBLEVIE
    ('fr-finess', '390783165', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE SOINS POST-AIGUS (CESPA)  PONT DU NAVOY, PONT DU NAVOY
    ('fr-finess', '400015517', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- IEAJA BISCAROSSE, BISCARROSSE
    ('fr-finess', '400791018', 'new', NULL, 'nothing of it on the map around'), -- CENTRE EUROPEEN DE REEDUCATION DU SPORTIF, CAPBRETON
    ('fr-finess', '410000277', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE PSYCHIATRIQUE DU CHATEAU DE LA BORDE, COUR CHEVERNY
    ('fr-finess', '410000285', 'place', 'n2939184463', 'Clinique médicale du Centre, 78 m away'), -- CLINIQUE MEDICALE DU CENTRE DU CHATEAU DE SAUMERY, HUISSEAU SUR COSSON
    ('fr-finess', '410000442', 'new', NULL, 'nothing of it on the map around'), -- RCRF LA MENAUDIERE, CHISSAY EN TOURAINE
    ('fr-finess', '420010258', 'none', NULL, 'care at home, no place to go to'), -- GCS SANTE A DOMICILE SAINT-PRIEST-EN-JAREZ, ST PRIEST EN JAREZ
    ('fr-finess', '420013468', 'none', NULL, 'a legal body or head office, no place of care'), -- GCS SANTE A DOMICILE - ET SIEGE, ST PRIEST EN JAREZ
    ('fr-finess', '420015216', 'none', NULL, 'a prison''s care unit'), -- UNITE PENITENTIAIRE - CHU DE SAINT-ETIENNE, LA TALAUDIERE
    ('fr-finess', '420017527', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE LA VUE ROANNE, ROANNE
    ('fr-finess', '420782096', 'place', 'r1000799', 'Centre médical des Sept Collines, 49 m away'), -- CENTRE MEDICAL MFL SSAM DES 7 COLLINES, ST ETIENNE
    ('fr-finess', '420783102', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE POST-CURE LA MUSARDIERE, MONTBRISON
    ('fr-finess', '430000216', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MEDICAL D'OUSSOULX, COUTEUGES
    ('fr-finess', '440004943', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE POST-CURE PSYCHIATRIQUE LA CHICOTIERE, ST HERBLAIN
    ('fr-finess', '440047496', 'none', NULL, 'foster families or flats, no place of care'), -- PLACEMENT FAMILIAL THERAPEUTIQUE POUR ENFANTS, ST NAZAIRE
    ('fr-finess', '440052397', 'none', NULL, 'foster families or flats, no place of care'), -- ACCUEIL FAMILIAL THERAPEUTIQUE, BOUGUENAIS
    ('fr-finess', '440055945', 'new', NULL, 'nothing of it on the map around'), -- MAISON DE NICODEME, NANTES
    ('fr-finess', '450025556', 'new', NULL, 'nothing of it on the map around'), -- UNITE HOSPITALIERE SPECIALEMENT AMENAGEE FLEURY LES AUBRAIS, FLEURY LES AUBRAIS
    ('fr-finess', '450025564', 'none', NULL, 'a prison''s care unit'), -- UNITE SANITAIRE EN MILIEU PENITENTIAIRE ORLEANS SARAN, SARAN
    ('fr-finess', '460006349', 'place', 'n7512423912', 'Ehpad Beauséjour, 31 m away'), -- SMR BEAUSEJOUR MERCUES, MERCUES
    ('fr-finess', '460008063', 'place', 'w666512175', 'Ehpad Montviguier, 72 m away'), -- USLD CH FIGEAC SITE EHPAD MONTVIGUIER, FIGEAC
    ('fr-finess', '460780554', 'new', NULL, 'nothing of it on the map around'), -- CHS JP FALRET LEYME PSY ET SMR, LEYME
    ('fr-finess', '460784895', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOPITAL DE JOUR PIJ SAINT CERE CHS JP FALRET, ST CERE
    ('fr-finess', '470000308', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE MEDECINE PHYSIQUE ET DE READAPTATION, VIRAZEIL
    ('fr-finess', '470008335', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE SOINS DR JEAN LUC GEOFFROY, MARMANDE
    ('fr-finess', '470008582', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE SOINS DU GRAVIER, AGEN
    ('fr-finess', '470013111', 'none', NULL, 'a laboratory of a hospital''s'), -- LACTARIUM DU DOCTEUR RAYMOND FOURCADE, MARMANDE
    ('fr-finess', '480000835', 'new', NULL, 'nothing of it on the map around'), -- SMR ADDICTOLOGIE SAINTE MARIE LA CANOURGUE, LA CANOURGUE
    ('fr-finess', '480002716', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- UNITE DE SOINS EN PSYCHIATRIE ADOLESCENTS MENDE, MENDE
    ('fr-finess', '480780212', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SOINS SMR CONDUITES ADDICTIVES LE BOY LANUEJOLS, LANUEJOLS
    ('fr-finess', '480780287', 'new', NULL, 'nothing of it on the map around'), -- SOINS MEDICAUX ET READAPTATION LES TILLEULS MARVEJOLS, MARVEJOLS
    ('fr-finess', '480783810', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE LONG SEJOUR DU CENTRE HOSPITALIER DE MENDE, MENDE CEDEX
    ('fr-finess', '490000254', 'new', NULL, 'nothing of it on the map around'), -- ETABLISSEMENT DE SANTE BAUGEOIS VALLEE-SITE DE BEAUFORT, BEAUFORT EN ANJOU
    ('fr-finess', '490000320', 'place', 'n7467363826', 'Hôpital de la Corniche, 85 m away'), -- HOPITAL DE LA CORNICHE ANGEVINE À CHALONNES-SUR-LOIRE, CHALONNES SUR LOIRE
    ('fr-finess', '490000601', 'new', NULL, 'nothing of it on the map around'), -- SMR LES RECOLLETS, DOUE EN ANJOU
    ('fr-finess', '490000643', 'new', NULL, 'nothing of it on the map around'), -- SOINS DE SUITE ET DE READAPTATION LES EUMENIDES, ANGERS CEDEX 02
    ('fr-finess', '490000700', 'place', 'w235683984', 'Village Santé, 58 m away'), -- SSR  PSM VILLAGE SANTE ST JOSEPH, MONTREVAULT SUR EVRE
    ('fr-finess', '490003282', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CESAME FOYER ROCHELOIRE - PONTS DE CE, LES PONTS DE CE
    ('fr-finess', '490007549', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE REGIONAL BASSE VISION ET TROUBLES DE L'AUDITION, ANGERS
    ('fr-finess', '490019148', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CESAME ROGER MISES POUR ENFANTS ET ADOLESCENTS, ANGERS
    ('fr-finess', '490539103', 'new', NULL, 'nothing of it on the map around'), -- UNITE DE SOINS DE LONGUE DUREE CENTRE HOSPITALIER POUANCE, OMBREE D ANJOU
    ('fr-finess', '500015292', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MAISON RURALE THERAPEUTIQUE  CERISY LA SALLE, CERISY LA SALLE
    ('fr-finess', '500017579', 'place', 'w68693536', 'Centre hospitalier de Coutances, 44 m away'), -- HOPITAL DE JOUR PR ENFANTS -FBS MANCHE, COUTANCES
    ('fr-finess', '500021449', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE RADIOTHERAPIE DE LA BAIE, AVRANCHES
    ('fr-finess', '510000284', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DES SACRES, CORMONTREUIL
    ('fr-finess', '510000292', 'new', NULL, 'nothing of it on the map around'), -- ETS HOSPITALIER DE SOINS DE SUITE ET DE READAPATION, EPERNAY
    ('fr-finess', '510000813', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- FOYER DE POST-CURE PSYCHIATRIQUE POUR ADULTES L'AMITIÉ, REIMS CEDEX
    ('fr-finess', '510024599', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE CLAIRMARAIS - EPSM MARNE, REIMS
    ('fr-finess', '510025703', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE PSYPRO REIMS, BEZANNES
    ('fr-finess', '520000431', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE D'ACCUEIL ET DE SOINS - ESPACE AVERROES ET CASA, ST DIZIER
    ('fr-finess', '520781972', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE ALIXIS JUVET ET LA MAISON DES GRANDS, CHAUMONT
    ('fr-finess', '530007707', 'none', NULL, 'an office, a school or a call centre'), -- CENTRE LOCAL INFORMATION COORDINATION PAYS CHATEAU GONTIER, CHATEAU GONTIER SUR MAYENN
    ('fr-finess', '530031384', 'new', NULL, 'nothing of it on the map around'), -- UNITE DE SOINS DE LONGUE DUREE JARDIN D'ARCADIE, MAYENNE
    ('fr-finess', '530031509', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SOINS DE LA BREHONNIERE, ASTILLE
    ('fr-finess', '540000148', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER 3H SANTE SITE DE CIREY SUR VEZOUZE, CIREY SUR VEZOUZE
    ('fr-finess', '540000726', 'new', NULL, 'nothing of it on the map around'), -- CENTRE SANITAIRE LES RIVES DU CHÂTEAU À BLAMONT, BLAMONT
    ('fr-finess', '540005196', 'new', NULL, 'nothing of it on the map around'), -- ETABLISSEMENT SOINS MEDICAUX ET DE READAPTATION LE CHATEAU, BACCARAT
    ('fr-finess', '540005410', 'place', 'n7453626854', 'Maison de Retraite, 85 m away'), -- UNITE DE SOINS DE LG DUREE DE CIREY SUR VEZ CH 3H SANTE, CIREY SUR VEZOUZE
    ('fr-finess', '540012549', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE SOINS PR ADOLESCENTS RATTACHE AU CPN, NANCY
    ('fr-finess', '540026499', 'none', NULL, 'a laboratory of a hospital''s'), -- LBM MULTISITE GHT LORRAINE NORD (CHR METZ-THIONVILLE), VAL DE BRIEY
    ('fr-finess', '550005441', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE D'ACCUEIL ET D'ECOUTE ADULTES VAUCOULEURS, VAUCOULEURS
    ('fr-finess', '560002974', 'place', 'w1043736171', 'Le Divit, 45 m away'), -- ETABLISSEMENT DE SANTE LE DIVIT, PLOEMEUR CEDEX
    ('fr-finess', '560004780', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOPITAL DE NUIT POUR ADULTES, VANNES
    ('fr-finess', '560009615', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE LONG SEJOUR - CH DE PONTIVY, PONTIVY CEDEX
    ('fr-finess', '560027013', 'none', NULL, 'foster families or flats, no place of care'), -- APPART THÉRAPEUTIQUE EPSM MORBIHAN, ST AVE
    ('fr-finess', '560027310', 'none', NULL, 'foster families or flats, no place of care'), -- APPART THÉRAPEUTIQUE VANNES, VANNES
    ('fr-finess', '560031361', 'none', NULL, 'foster families or flats, no place of care'), -- APPART THERAPEUTIQUE VANNES, VANNES
    ('fr-finess', '570000109', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION SPECIALISE SAINT LUC - NIDERVILLER, NIDERVILLER
    ('fr-finess', '570000166', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE GERIATRIE ST FRANÇOIS FORBACH GROUPE SOS SANTE, FORBACH
    ('fr-finess', '570000448', 'new', NULL, 'nothing of it on the map around'), -- CTRE MOYEN SEJOUR ET CONVAL. FILIERIS CHARLEVILLE SOUS BOIS, CHARLEVILLE SOUS BOIS
    ('fr-finess', '570000828', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SSR EN ADDICTOLOGIE LA FONTENELLE, MAIZEROY
    ('fr-finess', '570002287', 'new', NULL, 'nothing of it on the map around'), -- MAISON DE SANTE SAINTE MARGUERITE - NOVEANT, NOVEANT SUR MOSELLE
    ('fr-finess', '570003103', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE MEDECINE PHYSIQUE ET DE READAPTATION LE HOHBERG, SARREGUEMINES CEDEX
    ('fr-finess', '570013888', 'new', NULL, 'nothing of it on the map around'), -- UNITE SOINS DE LONGUE DUREE FILIERIS CHARLEVILLE SOUS BOIS, CHARLEVILLE SOUS BOIS
    ('fr-finess', '570015040', 'place', 'w85175883', 'Ehpad Les Cerisiers, 58 m away'), -- UNITE DE SOINS DE LONGUE DUREE FORBACH GROUPE SOS SANTE, FORBACH
    ('fr-finess', '570015065', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CLINIQUE DE PSYCHOLOGIE MEDICALE - HOPITAL ST-JOSEPH, PHALSBOURG
    ('fr-finess', '570016014', 'new', NULL, 'nothing of it on the map around'), -- USLD CRS SAINT LUC, NIDERVILLER
    ('fr-finess', '570023309', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MATHILDE SALOMON DE PHALSBOURG, PHALSBOURG
    ('fr-finess', '570028498', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE PSYPRO METZ, JOUY AUX ARCHES
    ('fr-finess', '580004836', 'new', NULL, 'nothing of it on the map around'), -- CENTRE COLBERT MEDECINE ET SSR, NEVERS
    ('fr-finess', '580005270', 'place', 'w624292583', 'Centre Hospitalier de Cosne sur Loire, 50 m away'), -- HOPITAL DE JOUR CMP CATTG ADULTES COSNE-COURS-SUR-LOIRE, COSNE COURS SUR LOIRE
    ('fr-finess', '580006286', 'new', NULL, 'nothing of it on the map around'), -- CLINEA LES PORTES DU NIVERNAIS, NEVERS
    ('fr-finess', '580971646', 'new', NULL, 'nothing of it on the map around'), -- USLD CH NEVERS SITE COLBERT, NEVERS
    ('fr-finess', '580972016', 'place', 'w282535775', 'Ehpad Pignelin, 88 m away'), -- CHAN USLD PIGNELIN, VARENNES VAUZELLES
    ('fr-finess', '590040044', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CPC L'ETAPE EPSM LILLE METROPOLE, TOURCOING
    ('fr-finess', '590040150', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- UTAFA - CH DOUAI, DOUAI
    ('fr-finess', '590056263', 'none', NULL, 'a legal body or head office, no place of care'), -- GROUPEMENT HOPITAUX INSTITUT CATHOLIQUE DE LILLE, LILLE
    ('fr-finess', '590060901', 'place', 'w1529918353', 'Centre Hospitalier Régional Universitaire de Lille, 48 m away'), -- SANTELYS SITE CHU LILLE, LOOS
    ('fr-finess', '590067047', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MAISON DE SANTÉ DES MALADIES MENTALES, VILLENEUVE D ASCQ
    ('fr-finess', '590072427', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE MEDIPSY ADOS DOUAI, ROOST WARENDIN
    ('fr-finess', '590791109', 'new', NULL, 'nothing of it on the map around'), -- CTRE RÉÉD POUR ALCOOLIQUES LES BRUYERES AUBERCHICOURT, AUBERCHICOURT
    ('fr-finess', '600001184', 'place', 'n6010354987', 'Hôpital Local de Granvilliers, 51 m away'), -- USLD HL GRANDVILLIERS, GRANDVILLIERS
    ('fr-finess', '600008510', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- L'ESTEREL AGNETZ ADO CHI EPSM OISE, AGNETZ
    ('fr-finess', '600008601', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CPC COMPIÈGNE ADULTE CHI EPSM OISE, COMPIEGNE
    ('fr-finess', '600009393', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- LA NOUVELLE FORGE, MONTATAIRE
    ('fr-finess', '600015911', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE PSYPRO DES PORTES DE L'OISE, ST MAXIMIN
    ('fr-finess', '600100283', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE RÉÉDUCATION ALPHONSE DE ROTHSCHILD, GOUVIEUX
    ('fr-finess', '600101687', 'new', NULL, 'nothing of it on the map around'), -- PAVILLON DE LA CHAUSSÉE, GOUVIEUX
    ('fr-finess', '600101752', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CTRE POST CURE L' AVENIR CHI EPSM OISE, CREIL
    ('fr-finess', '600105381', 'new', NULL, 'nothing of it on the map around'), -- USLD CONDÉ CHANTILLY, CHANTILLY
    ('fr-finess', '600111124', 'new', NULL, 'nothing of it on the map around'), -- SSR CONDÉ CHANTILLY, CHANTILLY
    ('fr-finess', '610000085', 'new', NULL, 'nothing of it on the map around'), -- CH  BELLEME, BELLEME
    ('fr-finess', '610000093', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER - SEES, SEES
    ('fr-finess', '610784050', 'place', 'n7572033311', 'Ehpad Les Pastels, 53 m away'), -- UNITÉ DE LONG SÉJOUR LES PASTELS - ALENCON, ALENCON CEDEX
    ('fr-finess', '610787822', 'place', 'n7572033311', 'Ehpad Les Pastels, 53 m away'), -- SOINS DE SUITE ET RÉADAPTATION LES PASTELS -  CHIC ALENCON, ALENCON CEDEX
    ('fr-finess', '620000281', 'new', NULL, 'nothing of it on the map around'), -- EPSM VAL DE LYS ARTOIS, ST VENANT
    ('fr-finess', '620003434', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HJ PSY ADULTE 62 G10 BETHUNE EPSM VAL DE LYS ARTOIS, BETHUNE
    ('fr-finess', '620003467', 'new', NULL, 'nothing of it on the map around'), -- SERVICE DE SOINS PALLIATIFS CH BETHUNE BEUVRY, BRUAY LA BUISSIERE
    ('fr-finess', '620009829', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOP JOUR BOULOGNE INSTITUT CAMIERS, BOULOGNE SUR MER
    ('fr-finess', '620024752', 'none', NULL, 'foster families or flats, no place of care'), -- AT ADULTES CALAIS CH CALAIS, CALAIS
    ('fr-finess', '620025031', 'none', NULL, 'foster families or flats, no place of care'), -- AT ADULTES CALAIS CH CALAIS, CALAIS
    ('fr-finess', '620027664', 'place', 'n12115527502', 'Fondation Jacques Calve, 65 m away'), -- ETABLISSEMENT HOPALE-CENTRE CALVÉ, BERCK
    ('fr-finess', '620028597', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- INSTITUT ALBERT CALMETTE DE CAMIERS SITE DE DESVRES, DESVRES
    ('fr-finess', '620034967', 'place', 'w209289975', 'Centre hospitalier de Béthune, 41 m away'), -- HOPITAL DE JOUR DE L'EPSM VAL DE LYS, BEUVRY
    ('fr-finess', '620038562', 'place', 'w936626440', 'Clinique Des Acacias, 92 m away'), -- CLINIQUE DES ACACIAS, CUCQ
    ('fr-finess', '620100495', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE SOINS DE SUITE ET DE RÉADAPTATION LES DRAGS, LE TOUQUET PARIS PLAGE
    ('fr-finess', '620102954', 'new', NULL, 'nothing of it on the map around'), -- ETABLISSEMENT DE SANTE FILIERIS SSR BULLY LES MINES, BULLY LES MINES
    ('fr-finess', '620115592', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE POST-CURE POUR MALADIES MENTALES CHATEAU D'ECOIVRE, ARRAS
    ('fr-finess', '630011211', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- SMR AUVERGNE BASSE VISION, CLERMONT FERRAND
    ('fr-finess', '630016590', 'new', NULL, 'nothing of it on the map around'), -- MECS L'ILE AUX ENFANTS, LA BOURBOULE
    ('fr-finess', '630780526', 'new', NULL, 'nothing of it on the map around'), -- Centre médical de Ceyrat, CEYRAT
    ('fr-finess', '630780559', 'new', NULL, 'nothing of it on the map around'), -- SSR MECS TZA-NOU - UGECAM, LA BOURBOULE
    ('fr-finess', '630781755', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MEDICAL INFANTILE DE ROMAGNAT, ROMAGNAT
    ('fr-finess', '640018818', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SOINS LA NOUVELLE AQUITAINE, PAU
    ('fr-finess', '640780581', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE PNEUMOLOGIE LES TERRASSES, CAMBO LES BAINS
    ('fr-finess', '640780631', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE GRANCHER CYRANO, CAMBO LES BAINS
    ('fr-finess', '640787149', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE RÉÉDUCATION FONCTIONNELLE DE SALIES DE BÉARN, SALIES DE BEARN
    ('fr-finess', '640791901', 'new', NULL, 'nothing of it on the map around'), -- USLD TRIKALDI A ST JEAN DE LUZ - CH DE LA COTE BASQUE, ST JEAN DE LUZ
    ('fr-finess', '660005869', 'place', 'w27063656', 'Centre hospitalier de Perpignan, 44 m away'), -- HJ EA DIDOT PERPIGNAN, PERPIGNAN
    ('fr-finess', '660008947', 'none', NULL, 'an office, a school or a call centre'), -- PLATE FORME SAMU SDIS 66, PERPIGNAN CEDEX 9
    ('fr-finess', '660780321', 'new', NULL, 'nothing of it on the map around'), -- POLE PEDIATRIQUE DE CERDAGNE OSSEJA, OSSEJA
    ('fr-finess', '660781097', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SOINS DE SUITE ET DE READAPTATION SUNNY COTTAGE, AMELIE LES BAINS PALALDA
    ('fr-finess', '660786823', 'place', 'w27063656', 'Centre hospitalier de Perpignan, 33 m away'), -- LABORATOIRE DE BIOCHIMIE DU CENTRE HOSPITALIER, PERPIGNAN
    ('fr-finess', '660786849', 'place', 'w27063656', 'Centre hospitalier de Perpignan, 33 m away'), -- LABORATOIRE DU CENTRE DEPARTEMENTAL DE TRANSFUSION SANGUINE, PERPIGNAN
    ('fr-finess', '670000215', 'place', 'w837360705', 'Hôpital Le Neuenberg, 82 m away'), -- HOPITAL DU NEUENBERG, INGWILLER
    ('fr-finess', '670013341', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ENDOSAV, SAVERNE
    ('fr-finess', '670016179', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CTRE JOUR ENFANT ADOLESCENT ET FAMILLE VALLE DE LA BRUCHE, MOLSHEIM
    ('fr-finess', '670780501', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SOINS DE SUITE ET DE RÉADAP EN ADDICTO MARIENBRONN, Lobsann
    ('fr-finess', '670799675', 'place', 'w837360705', 'Hôpital Le Neuenberg, 82 m away'), -- SOINS DE LONGUE DUREE LE NEUENBERG, INGWILLER
    ('fr-finess', '680000130', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION DE MULHOUSE, MULHOUSE CEDEX 2
    ('fr-finess', '680000221', 'place', 'n7453218775', 'Hôpital Saint-Vincent, 41 m away'), -- HOPITAL SAINT-VINCENT, ODEREN
    ('fr-finess', '680000304', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MEDICAL LE ROGGENBERG, ALTKIRCH CEDEX
    ('fr-finess', '680000312', 'place', 'n384795790', 'Pôle de Gérontologie Saint-Damien, 111 m away'), -- SSR POLE DE GERONTOLOGIE SAINT DAMIEN, MULHOUSE CEDEX 1
    ('fr-finess', '680013547', 'place', 'n384795790', 'Pôle de Gérontologie Saint-Damien, 111 m away'), -- LONG SEJOUR DU POLE DE GERONTOLOGIE SAINT DAMIEN, MULHOUSE CEDEX 1
    ('fr-finess', '680019858', 'none', NULL, 'foster families or flats, no place of care'), -- SERVICE PLACEMENT FAMILIAL THERAP 68 G02 ET G03 CH ROUFFACH, MUNSTER
    ('fr-finess', '690000336', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE L'OUEST LYONNAIS, VAUGNERAY
    ('fr-finess', '690029194', 'none', NULL, 'a legal body or head office, no place of care'), -- HOSPICES CIVILS DE LYON - SIEGE, LYON
    ('fr-finess', '690033758', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CEMADO, VENISSIEUX
    ('fr-finess', '690037247', 'none', NULL, 'a hospital''s pharmacy, stores or sterilisation'), -- STERILISATION CENTRALE DES DISPOSITIFS MEDICAUX - HCL, ST PRIEST
    ('fr-finess', '690041496', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ADDIPSY LYON, LYON
    ('fr-finess', '690043393', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- C2RBP LYON METROPOLE, LYON
    ('fr-finess', '690043476', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DU PARC - CAK, LYON
    ('fr-finess', '690045158', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ADDIPSY CENTRE LYONNAIS DES EMOTIONS ET DES APPRENTISSAGES, LYON
    ('fr-finess', '690051677', 'new', NULL, 'nothing of it on the map around'), -- MAISON SAINT MARTIN, LYON
    ('fr-finess', '690806054', 'none', NULL, 'a legal body or head office, no place of care'), -- LONG SEJOUR DES HOSPICES CIVILES DE LYON - SIEGE, LYON
    ('fr-finess', '690809140', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- DISPOSITIF VENISSIEUX G27, VENISSIEUX
    ('fr-finess', '700000045', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE MEDICALE BRUGNON AGACHE, BEAUJEU ET QUITTEUR
    ('fr-finess', '700001027', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHS ST REMY ET NFC CPIJ LURE, LURE
    ('fr-finess', '700001035', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHS ST REMY ET NFC CPIJ GRAY, GRAY
    ('fr-finess', '700001738', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHS ST REMY ET NFC CPG JUSSEY, JUSSEY
    ('fr-finess', '700004245', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHS ST REMY ET NFC CPIJ LES HABERGES, VESOUL
    ('fr-finess', '700004542', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHS ST REMY ET NFC CPG HERICOURT, HERICOURT
    ('fr-finess', '700783244', 'place', 'n7411826415', 'Centre de Psychiatrie Générale, 97 m away'), -- CHS ST REMY ET NORD FRANCHE COMTE CPG VESOUL, VESOUL
    ('fr-finess', '710014317', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- INSTITUT DE CANCEROLOGIE DE BOURGOGNE, CHALON SUR SAONE CEDEX
    ('fr-finess', '710015231', 'none', NULL, 'care at home, no place to go to'), -- HAD NORD SAONE ET LOIRE, CHALON SUR SAONE
    ('fr-finess', '710015587', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE LE GOUZ, LOUHANS
    ('fr-finess', '720000389', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MEDICAL GEORGES COULON, LE GRAND LUCE
    ('fr-finess', '730780475', 'new', NULL, 'nothing of it on the map around'), -- SMR ARC EN CIEL - TRESSERVE, TRESSERVE
    ('fr-finess', '730780681', 'new', NULL, 'nothing of it on the map around'), -- CRF SAINT ALBAN, ST ALBAN LEYSSE
    ('fr-finess', '740017249', 'none', NULL, 'a prison''s care unit'), -- USMP CAGT MAISON D'ARRET BONNEVILLE, BONNEVILLE
    ('fr-finess', '750003931', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE D ACCUEIL ET DE CRISE ADULTES CHS STE ANNE, PARIS
    ('fr-finess', '750005779', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CTRE HOSPI SPECIALISE MALADIES MENTALES COLONEL BONNET, PARIS
    ('fr-finess', '750007668', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ESPACE DE TRAITEMENT ET READAPTATION, PARIS
    ('fr-finess', '750021008', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CLINIQUE DENTAIRE INSTITUT NATIONAL DES INVALIDES, PARIS
    ('fr-finess', '750038358', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE POST CURE LEMERCIER, PARIS
    ('fr-finess', '750039448', 'none', NULL, 'foster families or flats, no place of care'), -- CENTRE D ACCUEIL FAMILIAL THERAPEUTIQUE ENFANTS, PARIS
    ('fr-finess', '750049561', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DES EPINETTES, PARIS
    ('fr-finess', '750057028', 'new', NULL, 'nothing of it on the map around'), -- ETABLISSEMENT DE SANTE MENTALE DE PARIS GROUPE MGEN, PARIS
    ('fr-finess', '750064479', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- HOSPITALISATION PRIVEE D’ADDICTOLOGIE-SSR ADDICTO PARIS 15, PARIS
    ('fr-finess', '750071185', 'new', NULL, 'nothing of it on the map around'), -- CLINALLIANCE PARIS 18, PARIS
    ('fr-finess', '750078578', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ESPACE ADOS - DG, PARIS
    ('fr-finess', '750140030', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- POLYCLINIQUE PSYCHIATRIQUE RENE ANGELERGUES, PARIS
    ('fr-finess', '750140055', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE RENE CAPITANT, PARIS
    ('fr-finess', '750170425', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ESPACE PHARE - HOPITAL DE JOUR GERONTOPSYCHIATRIQUE, PARIS
    ('fr-finess', '750510042', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE POST CURE L ELAN RETROUVE, PARIS
    ('fr-finess', '750510059', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- FOYER DE POST CURE WATTEAU, PARIS
    ('fr-finess', '750790164', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE ROOSEVELT-CENTRE MEDICO CHIRURGICAL ORL ET OPHTAMO, PARIS
    ('fr-finess', '750801524', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CLINIQUE DENTAIRE JEAN DELIBERO, PARIS
    ('fr-finess', '750802977', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- FOYER DE POST CURE CENTRE RENE CAPITANT, PARIS
    ('fr-finess', '750808578', 'new', NULL, 'nothing of it on the map around'), -- SOINS DE SUITE READAPTATION INSTITUT NATIONAL DES INVALIDES, PARIS SP 07
    ('fr-finess', '750826166', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ESPACE JEUNES ADULTES, PARIS
    ('fr-finess', '750827990', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- FOYER DE POST CURE CAILLAUX DU CHS SAINTE ANNE, PARIS
    ('fr-finess', '750835084', 'none', NULL, 'a legal body or head office, no place of care'), -- GCS CROIX SAINT-SIMON - SIEGE, Paris
    ('fr-finess', '760023671', 'place', 'w211666732', 'Maison de Retraite Boucicaut, 77 m away'), -- USLD BOUCICAUT MONT ST AIGNAN, MONT ST AIGNAN
    ('fr-finess', '760026161', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- PEDO PSYCHIATRIE FECAMP GHH, FECAMP
    ('fr-finess', '760035675', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CEGIDD ANTENNE FECAMP - GHH, FECAMP
    ('fr-finess', '760038562', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE SOINS CARNOT, ELBEUF
    ('fr-finess', '760040303', 'none', NULL, 'a hospital''s pharmacy, stores or sterilisation'), -- PLPH CHU DE ROUEN, LE GRAND QUEVILLY
    ('fr-finess', '760781054', 'new', NULL, 'nothing of it on the map around'), -- CENTRE SSR ET READAPTATION ET RF PEDIATRIQUE ASS LADAPT, CAUDEBEC LES ELBEUF
    ('fr-finess', '760806034', 'place', 'n12184050303', 'Centre Medico Psychologique des Sources, 43 m away'), -- CMP GTA CATTP ENFANTS FORGES LES EAUX, FORGES LES EAUX
    ('fr-finess', '770000420', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION FONCTIONNELLE ELLEN POIDATZ, ST FARGEAU PONTHIERRY
    ('fr-finess', '770014934', 'none', NULL, 'care at home, no place to go to'), -- SERVICE D HOSPITALISATION A DOMICILE, MEAUX
    ('fr-finess', '770016467', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DES PAYS DE MEAUX, MAREUIL LES MEAUX
    ('fr-finess', '770021178', 'none', NULL, 'a legal body or head office, no place of care'), -- GCS HAD REGION DE MELUN SIEGE, VAUX LE PENIL
    ('fr-finess', '770021186', 'none', NULL, 'care at home, no place to go to'), -- GRPT DE COOPERATION SANITAIRE HAD REGION DE MELUN - ACTIVITE, VAUX LE PENIL
    ('fr-finess', '770021640', 'none', NULL, 'care at home, no place to go to'), -- UNITE D'HEMODIALYSE A DOMICILE, MELUN
    ('fr-finess', '770027696', 'new', NULL, 'nothing of it on the map around'), -- CARRE HAUSMANN FONDATION RENAISSANCE SANITAIRE, JOSSIGNY
    ('fr-finess', '770150027', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE FSEF NEUFMOUTIERS EN BRIE, NEUFMOUTIERS EN BRIE
    ('fr-finess', '770420024', 'place', 'n2149999168', 'Le Prieuré, 136 m away'), -- ETABLISSEMENT DE SSR LE PRIEURE, AVON CEDEX
    ('fr-finess', '780018743', 'place', 'n3622046875', 'Centre de gérontologie clinique Léopold Bellan, 60 m away'), -- CTRE DE SOINS DE SUITE GERONTOLOGIE CLINIQUE LEOPOLD BELLAN, MAGNANVILLE
    ('fr-finess', '780022760', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SSR DE GUYANCOURT - LE GRAND PARC - INICEA, GUYANCOURT
    ('fr-finess', '780023149', 'new', NULL, 'nothing of it on the map around'), -- SSR CHIMM BECHEVILLE CENTRE HOSPITALIER FRANCOIS QUESNAY, LES MUREAUX
    ('fr-finess', '780023164', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE REEDUCATION L'OISEAU BLANC, MANTES LA JOLIE
    ('fr-finess', '780140018', 'new', NULL, 'nothing of it on the map around'), -- INSTITUT MGEN DE LA VERRIERE, LA VERRIERE
    ('fr-finess', '780140075', 'new', NULL, 'nothing of it on the map around'), -- CENTRE SPECIALISE GILBERT RABY, MEULAN EN YVELINES
    ('fr-finess', '780300083', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE MEDICALE DE GOUSSONVILLE - GROUPE CLINEA, GOUSSONVILLE
    ('fr-finess', '780300109', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE MEDICALE DU VAL DE SEINE LOUVECIENNE - INICEA, LOUVECIENNES
    ('fr-finess', '780801510', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE POST CURE HOUILLES, HOUILLES
    ('fr-finess', '780823498', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CH SPECIALISE LUTTE MALADIES MENTALES PASCAL, BOIS D ARCY
    ('fr-finess', '780825816', 'new', NULL, 'nothing of it on the map around'), -- SMR LES PINS, Richebourg
    ('fr-finess', '790000186', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE READAPTATION DE NIORT-CHAURAY, CHAURAY
    ('fr-finess', '790000269', 'new', NULL, 'nothing of it on the map around'), -- SSR PEDIATRIQUE LES TERRASSES NIORT, NIORT CEDEX
    ('fr-finess', '790000681', 'new', NULL, 'nothing of it on the map around'), -- MELIORIS LE GRAND FEU, NIORT CEDEX
    ('fr-finess', '790014732', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- ANTENNE CEGIDD - SITE BRESSUIRE, BRESSUIRE
    ('fr-finess', '790016844', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- LIEU DE VIE PSY. - 79G01, NIORT
    ('fr-finess', '790020853', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE MEDIPSY NIORT, Niort
    ('fr-finess', '790020960', 'none', NULL, 'care at home, no place to go to'), -- CH NIORT- HAD SUD DEUX SEVRES, NIORT
    ('fr-finess', '800000150', 'new', NULL, 'nothing of it on the map around'), -- SSR PCP ALBERT-ETABLISSEMENT DU VAL D'ANCRE, ALBERT
    ('fr-finess', '800000440', 'place', 'n12339455323', 'Hôpital Jules Lescarde, 186 m away'), -- CH CHIMR ROYE, ROYE
    ('fr-finess', '800000507', 'place', 'n14019659801', 'CHIBS Centre Hospitalier Intercommunal Baie de Somme, 97 m away'), -- CH CHIBS SAINT-VALERY-SUR-SOMME, ST VALERY SUR SOMME
    ('fr-finess', '800006231', 'new', NULL, 'nothing of it on the map around'), -- SSR CH ABBEVILLE, ABBEVILLE CEDEX
    ('fr-finess', '800009425', 'place', 'n14019659801', 'CHIBS Centre Hospitalier Intercommunal Baie de Somme, 97 m away'), -- USLD CHIBS SAINT-VALERY-SUR-SOMME, ST VALERY SUR SOMME
    ('fr-finess', '800009730', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE D'ADICTOLOGIE SESAME, AMIENS
    ('fr-finess', '800012528', 'new', NULL, 'nothing of it on the map around'), -- SSR PAUCHET CORBIE, CORBIE
    ('fr-finess', '800016719', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- PFT DE PÉDOPSYCHIATRIE, AMIENS
    ('fr-finess', '800017253', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHU AMIENS IOP, AMIENS
    ('fr-finess', '800019499', 'place', 'n300055323', 'Centre Hospitalier de Corbie, 47 m away'), -- CMP CORBIE 80I02 ENFANTS, CORBIE
    ('fr-finess', '800021818', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE PSYPRO AMIENS, AMIENS
    ('fr-finess', '810000158', 'place', 'n7533292540', 'EHPAD Le Refuge Protestant, 44 m away'), -- SSR LE REFUGE PROTESTANT MAZAMET, MAZAMET
    ('fr-finess', '810000539', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER DE GRAULHET (HOP PROXIMITE), GRAULHET CEDEX
    ('fr-finess', '810010488', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CHS JAMET EA ROSIERS GAILLAC, GAILLAC
    ('fr-finess', '810100313', 'new', NULL, 'nothing of it on the map around'), -- UNITE SOINS LONGUE DUREE CENTRE HOSPITALIER LAVAUR, LAVAUR
    ('fr-finess', '820000420', 'new', NULL, 'nothing of it on the map around'), -- CENTRE HOSPITALIER TURENNE SITE NEGREPELISSE (HOP PROXIMITE), NEGREPELISSE
    ('fr-finess', '820003911', 'new', NULL, 'nothing of it on the map around'), -- FONDATION JOHN BOST PAVILLON LOU CAMIN, MONTAUBAN
    ('fr-finess', '820010866', 'new', NULL, 'nothing of it on the map around'), -- CENTRE MIDI GASCOGNE BRESSOLS, BRESSOLS
    ('fr-finess', '830003877', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE LA BASTIDE, CALLIAN
    ('fr-finess', '830028668', 'none', NULL, 'foster families or flats, no place of care'), -- APPARTS THERAPEUTIQUES-ISNARD-LA SEYNE, LA SEYNE SUR MER
    ('fr-finess', '830029179', 'place', 'w415133327', 'Clinique Malartic, 36 m away'), -- CLINIQUE MALARTIC, Ollioules
    ('fr-finess', '830029203', 'place', 'w415133327', 'Clinique Malartic, 36 m away'), -- POLYCLINIQUE MALARTIC, Ollioules
    ('fr-finess', '830100087', 'new', NULL, 'nothing of it on the map around'), -- CENTRE CARDIO VASCULAIRE DE SAINT RAPHAEL LA CHENEVIERE, ST RAPHAEL
    ('fr-finess', '830100814', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE HELIADES SANTE, FREJUS
    ('fr-finess', '830212742', 'place', 'n7899373174', 'Ehpad La Source, 94 m away'), -- CH BRIGNOLES SLD, BRIGNOLES CEDEX
    ('fr-finess', '830215141', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- VILLA NOVA LA GARDE, LA GARDE
    ('fr-finess', '850002130', 'new', NULL, 'nothing of it on the map around'), -- SMRA EN ADDICTOLOGIE LES METIVES LA ROCHE SUR YON, La Roche-sur-Yon
    ('fr-finess', '850021049', 'place', 'w179519227', 'EHPAD - Centre Hospitalier Côte de Lumière, 91 m away'), -- USLD LES MAISONNEES DE LUMIERE, LES SABLES D OLONNE CEDEX
    ('fr-finess', '860010552', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CDAG - CTRE DEPIST. ANON. & GRAT., POITIERS
    ('fr-finess', '860011410', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CRF VISION-AUDITION SAINT BENOIT, ST BENOIT
    ('fr-finess', '860782200', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- SOINS REHABILITATION JB PUSSIN, NIEUIL L ESPOIR
    ('fr-finess', '870016607', 'place', 'w61683110', 'Centre hospitalier Jacques Boutard, 65 m away'), -- CENTRE PROXIMITE SANTE MENTALE BASSIN AREDIEN - HOPITAL JOUR, ST YRIEIX LA PERCHE
    ('fr-finess', '870019049', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- IEAJA LIMOGES, LIMOGES
    ('fr-finess', '880000179', 'new', NULL, 'nothing of it on the map around'), -- CHI HOPITAUX DU MASSIF DES VOSGES - SITE FRAIZE, FRAIZE
    ('fr-finess', '880780507', 'new', NULL, 'nothing of it on the map around'), -- MAISON DE REPOS ET DE CONVALESCENCE LA LOUVIERE, SENONES
    ('fr-finess', '890001779', 'new', NULL, 'nothing of it on the map around'), -- UNITÉ D'HOSPITALISATION PSYCHIATRIQUE ADULTES HENRI EY, SENS
    ('fr-finess', '890005689', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE ACCUEIL ET SOINS ADOLESCENTS, SENS
    ('fr-finess', '890011133', 'place', 'n7595343703', 'Ehpad Le Hameau de l''Hôpital, 52 m away'), -- CENTRE DE GÉRIATRIE DU CENTRE HOSPITALIER DE JOIGNY, JOIGNY
    ('fr-finess', '890971492', 'place', 'n4489306591', 'Résidence Lilas-Amandiers, 36 m away'), -- UNITE DE SOINS DE LONGUE DUREE SITE MDRY, AUXERRE
    ('fr-finess', '890975501', 'new', NULL, 'nothing of it on the map around'), -- HL R BONNION  VILLENEUVE-SUR-YONNE, VILLENEUVE SUR YONNE
    ('fr-finess', '900000647', 'new', NULL, 'nothing of it on the map around'), -- CHSLD LE CHENOIS, BAVILLIERS
    ('fr-finess', '910008739', 'none', NULL, 'foster families or flats, no place of care'), -- SAFT RUE DE PARIS ETAMPES, ETAMPES
    ('fr-finess', '910018902', 'place', 'w32940084', 'Centre hospitalier de Longjumeau, 40 m away'), -- CENTRE INTERSECTORIEL ACCUEIL ET CRISE, LONGJUMEAU
    ('fr-finess', '910025097', 'new', NULL, 'nothing of it on the map around'), -- CENTRE SOINS DE SUITE ET READAPTATION KORIAN JUVISY, JUVISY SUR ORGE
    ('fr-finess', '910310010', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE CHATEAU DU BEL AIR GROUPE CLINEA, CROSNE
    ('fr-finess', '910310028', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DU CHATEAU  DE  VILLEBOUZIN, LONGPONT SUR ORGE
    ('fr-finess', '910806371', 'place', 'w1036557444', 'Pôle de Gérontologie - Centre hospitalier d''Arpajon, 135 m away'), -- MOYEN SEJOUR DU CENTRE HOSPITALIER D ARPAJON, EGLY
    ('fr-finess', '910812577', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- UNITE CLINIQUE J LACAN, YERRES
    ('fr-finess', '910815992', 'place', 'n3985905923', 'Hôpital Privé Gériatrique les Magnolias, 103 m away'), -- UNITE DE SOINS DE LONGUE DUREE, BALLAINVILLIERS
    ('fr-finess', '920002508', 'place', 'r6958442', 'Les Abondances, 36 m away'), -- UNITE DE SOINS DE LONGUE DUREE LES ABONDANCES, BOULOGNE BILLANCOURT
    ('fr-finess', '920012069', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- RELAIS JEUNES DE SEVRES, SEVRES
    ('fr-finess', '920014099', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE REEDUCATION FONCTIONNELLE DE PARIS NORD, ASNIERES SUR SEINE
    ('fr-finess', '920021771', 'none', NULL, 'care at home, no place to go to'), -- HOSPITALISATION A DOMICILE, MONTROUGE
    ('fr-finess', '920024205', 'place', 'r6958442', 'Les Abondances, 36 m away'), -- SOINS DE SUITE ET DE READAPTATION, BOULOGNE BILLANCOURT
    ('fr-finess', '920024734', 'none', NULL, 'foster families or flats, no place of care'), -- ACCUEIL FAMILIAL THERAPEUTIQUE DANTON, GENNEVILLIERS
    ('fr-finess', '920037769', 'new', NULL, 'nothing of it on the map around'), -- GPE HOSP SAINT-JOSEPH - SITE MONTROUGE, MONTROUGE
    ('fr-finess', '920140019', 'new', NULL, 'nothing of it on the map around'), -- ETABLISSEMENT DE SANTE MENTALE DE RUEIL MALMAISON GRP MGEN, RUEIL MALMAISON
    ('fr-finess', '920300258', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE SOINS DE SUITE ET DE READAPTATION CARDIOVASCULAIRE, CHATILLON CEDEX
    ('fr-finess', '920300985', 'new', NULL, 'nothing of it on the map around'), -- HOPITAL NORD VILLENEUVE LA GARENNE 92, VILLENEUVE LA GARENNE
    ('fr-finess', '920700010', 'new', NULL, 'nothing of it on the map around'), -- CTRE ELISABETH DE LA PANOUSE REEDUC MOTRICE DES TOUTS PETITS, ANTONY
    ('fr-finess', '920803798', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE CHIRURGICALE DE LA DEFENSE, NANTERRE
    ('fr-finess', '920811635', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE D ACCUEIL ET DE SOINS INFANTO JUVENILE, SURESNES
    ('fr-finess', '920812872', 'none', NULL, 'care at home, no place to go to'), -- CENTRE THOMAS LEMAITRE  SERVICE SOINS INFIRMIERS A DOMICILE, NANTERRE
    ('fr-finess', '930006648', 'new', NULL, 'nothing of it on the map around'), -- CENTRE DE MEDECINE PHYSIQUE ET DE READAPTATION DE BOBIGNY, BOBIGNY
    ('fr-finess', '930008818', 'new', NULL, 'nothing of it on the map around'), -- UNITE HOSP CLOS BENARD AUBERVILLIERS, AUBERVILLIERS
    ('fr-finess', '930020987', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DES PLATANES, EPINAY SUR SEINE
    ('fr-finess', '930021431', 'new', NULL, 'nothing of it on the map around'), -- HOPITAL PEDIATRIQUE READAPTATION ALICE BLUM RIBES - HPRA, MONTREUIL CEDEX
    ('fr-finess', '930022496', 'new', NULL, 'nothing of it on the map around'), -- INSTITUT HOSPITALIER SOINS ETUDES AUBERVILLIERS, AUBERVILLIERS
    ('fr-finess', '930026125', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- UNITE D ETHNOPSYCHIATRIE, AUBERVILLIERS
    ('fr-finess', '930031398', 'new', NULL, 'nothing of it on the map around'), -- SSR CLINIQUE DES PLATANES, MONTREUIL
    ('fr-finess', '940002553', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MAISON, RUNGIS
    ('fr-finess', '940300080', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DE SOINS DE SUITE DE CHOISY, CHOISY LE ROI
    ('fr-finess', '940300502', 'new', NULL, 'nothing of it on the map around'), -- MAISON DE SANTE CHIRURGICALE, VILLENEUVE ST GEORGES
    ('fr-finess', '940310014', 'new', NULL, 'nothing of it on the map around'), -- MAISON DE SANTE DE NOGENT SUR MARNE, NOGENT SUR MARNE
    ('fr-finess', '940510027', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE POST CURE UDSM EST PARIS SAINT MAUR, ST MAUR DES FOSSES
    ('fr-finess', '940800709', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- FOYER POST CURE INTERSECTORIEL POLE 94G02, BRY SUR MARNE
    ('fr-finess', '940808579', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CTRE DE PREVENTION ALCOOLIQUES HENRI DUCHENE CHOISY LE ROI, CHOISY LE ROI
    ('fr-finess', '950000042', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- CENTRE DE TRANSITION LA GALIOTE, ARGENTEUIL
    ('fr-finess', '950000695', 'new', NULL, 'nothing of it on the map around'), -- HOPITAL NOVO SITE SAINT MARTIN DU TERTRE, ST MARTIN DU TERTRE
    ('fr-finess', '950046458', 'new', NULL, 'nothing of it on the map around'), -- HOPITAL PRIVE D'ADDICTOLOGIE - SSR CLINIQUE DU VAL D OISE, ARGENTEUIL
    ('fr-finess', '950049551', 'clinic', NULL, 'a day unit, a consultation or a post-cure home'), -- MAISONS HOSPITALIERES DE CERGY - DOTATIONS GLOBALES, CERGY
    ('fr-finess', '950300087', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE SOINS DE SUITE DE BELLOY EN FRANCE, BELLOY EN FRANCE
    ('fr-finess', '950300376', 'new', NULL, 'nothing of it on the map around'), -- CLINIQUE DES SOURCES, MONTMORENCY
    ('fr-finess', '950310011', 'new', NULL, 'nothing of it on the map around'), -- CLINQUE NEURO PSYCHIATRIQUE LES ORCHIDEES, ANDILLY
    ('fr-finess', '950808667', 'new', NULL, 'nothing of it on the map around') -- USLD HOPITAL NOVO DE BEAUMONT, ST MARTIN DU TERTRE
;

-- Fuel stations.
INSERT INTO official_checked VALUES
    ('fr-fuel', '14130011', 'place', 'w1362846100', 'Avia, 218 m away on the same motorway area'),
    ('fr-fuel', '26300017', 'place', 'w643170464', 'Carrefour Market, 61 m away'),
    ('fr-fuel', '28310013', 'place', 'n3334057677', 'Total, 53 m away'),
    ('fr-fuel', '34790003', 'place', 'n1503101237', 'Station Grabels, 85 m away'),
    ('fr-fuel', '46150002', 'place', 'n5645669128', 'Spar, 121 m away'),
    ('fr-fuel', '57800003', 'place', 'n1347311728', 'Total, 55 m away'),
    ('fr-fuel', '63730002', 'place', 'w400879798', 'Auchan, 52 m away'),
    ('fr-fuel', '67190010', 'place', 'n1311586942', 'Auchan, 83 m away'),
    ('fr-fuel', '67210005', 'place', 'n611293210', 'Auchan, 109 m away'),
    ('fr-fuel', '67560003', 'place', 'n4897671228', 'Auchan, 90 m away'),
    ('fr-fuel', '68480005', 'place', 'w365379045', 'Total, 149 m away'),
    ('fr-fuel', '70130002', 'place', 'n4829594052', 'Avia, 256 m away, the village''s only one'),
    ('fr-fuel', '81270001', 'place', 'n6469416485', 'the village''s only one, 72 m away'),
    ('fr-fuel', '82600002', 'place', 'w267521983', 'TotalEnergies, 66 m away'),
    ('fr-fuel', '83200005', 'place', 'w145369678', '147 m away'),
    ('fr-fuel', '85170009', 'place', 'n7490168516', 'Station U, 53 m away'),
    ('fr-fuel', '88500008', 'place', 'w337646253', 'Carrefour, 132 m away'),
    ('fr-fuel', '91100022', 'place', 'w63590637', 'Esso, 153 m away'),
    ('fr-fuel', '95640001', 'place', 'w399548339', 'Carrefour, 51 m away')
;

-- Shelters.
INSERT INTO official_checked VALUES
    ('fr-finess', '130047236', 'none', NULL, 'the same residence as 130037328, registered twice')
;
