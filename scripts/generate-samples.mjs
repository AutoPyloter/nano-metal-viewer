import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const samplesDir = path.join(__dirname, '..', 'public', 'samples');
fs.mkdirSync(samplesDir, { recursive: true });

// 1. Gecerli IFC2X3 ornek bina modeli (temel doseme + 4 duvar + 4 kolon + cati + Pset)
const sampleIfc = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');
FILE_NAME('ornek-bina.ifc','2026-12-21T12:00:00',('Muhendis'),('CAD-BIM Viewer'),'IFC Generator','CAD-BIM Viewer','');
FILE_SCHEMA(('IFC2X3'));
ENDSEC;
DATA;
#1=IFCPERSON($,'Muhendis','Demo',$,$,$,$,$);
#2=IFCORGANIZATION($,'CAD-BIM Viewer',$,$,$);
#3=IFCPERSONANDORGANIZATION(#1,#2,$);
#4=IFCAPPLICATION(#2,'1.0','CAD-BIM Viewer','CBV');
#5=IFCOWNERHISTORY(#3,#4,$,.ADDED.,$,$,$,1766318400);
#6=IFCDIRECTION((1.,0.,0.));
#7=IFCDIRECTION((0.,1.,0.));
#8=IFCDIRECTION((0.,0.,1.));
#9=IFCCARTESIANPOINT((0.,0.,0.));
#10=IFCAXIS2PLACEMENT3D(#9,#8,#6);
#11=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);
#12=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#11,$,.MODEL_VIEW.,$);
#13=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#14=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#15=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);
#16=IFCUNITASSIGNMENT((#13,#14,#15));
#17=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',#5,'Ornek Yapi Projesi','Test IFC2X3 Modeli',$,$,$,(#11),#16);
#18=IFCLOCALPLACEMENT($,#10);
#19=IFCSITE('1YvctVUKr0kugbFTf53O9L',#5,'Santiye Alani',$,$,#18,$,$,.ELEMENT.,$,$,$,$,$);
#20=IFCLOCALPLACEMENT(#18,#10);
#21=IFCBUILDING('2YvctVUKr0kugbFTf53O9L',#5,'Atolye Binasi',$,$,#20,$,$,.ELEMENT.,$,$,$);
#22=IFCLOCALPLACEMENT(#20,#10);
#23=IFCBUILDINGSTOREY('3YvctVUKr0kugbFTf53O9L',#5,'Zemin Kat',$,$,#22,$,$,.ELEMENT.,0.);
#24=IFCRELAGGREGATES('4YvctVUKr0kugbFTf53O9L',#5,$,$,#17,(#19));
#25=IFCRELAGGREGATES('5YvctVUKr0kugbFTf53O9L',#5,$,$,#19,(#21));
#26=IFCRELAGGREGATES('6YvctVUKr0kugbFTf53O9L',#5,$,$,#21,(#23));

#30=IFCCARTESIANPOINT((0.,0.));
#31=IFCAXIS2PLACEMENT2D(#30,$);

/* Temel Doseme 8m x 6m x 0.35m */
#40=IFCCARTESIANPOINT((0.,0.,0.));
#41=IFCAXIS2PLACEMENT3D(#40,#8,#6);
#42=IFCLOCALPLACEMENT(#22,#41);
#43=IFCRECTANGLEPROFILEDEF(.AREA.,'Temel',#31,8.0,6.0);
#44=IFCEXTRUDEDAREASOLID(#43,#10,#8,0.35);
#45=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#44));
#46=IFCPRODUCTDEFINITIONSHAPE($,$,(#45));
#47=IFCSLAB('7YvctVUKr0kugbFTf53O01',#5,'Temel Dosemesi','C30 Betonarme',$,#42,#46,'SLAB-01',.BASESLAB.);

/* Guney Duvar */
#50=IFCCARTESIANPOINT((0.,-2.85,0.35));
#51=IFCAXIS2PLACEMENT3D(#50,#8,#6);
#52=IFCLOCALPLACEMENT(#22,#51);
#53=IFCRECTANGLEPROFILEDEF(.AREA.,'DuvarG',#31,7.4,0.25);
#54=IFCEXTRUDEDAREASOLID(#53,#10,#8,3.2);
#55=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#54));
#56=IFCPRODUCTDEFINITIONSHAPE($,$,(#55));
#57=IFCWALLSTANDARDCASE('7YvctVUKr0kugbFTf53O02',#5,'Guney Duvar','25cm Tugla Duvar',$,#52,#56,'W-01');

/* Kuzey Duvar */
#60=IFCCARTESIANPOINT((0.,2.85,0.35));
#61=IFCAXIS2PLACEMENT3D(#60,#8,#6);
#62=IFCLOCALPLACEMENT(#22,#61);
#63=IFCRECTANGLEPROFILEDEF(.AREA.,'DuvarK',#31,7.4,0.25);
#64=IFCEXTRUDEDAREASOLID(#63,#10,#8,3.2);
#65=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#64));
#66=IFCPRODUCTDEFINITIONSHAPE($,$,(#65));
#67=IFCWALLSTANDARDCASE('7YvctVUKr0kugbFTf53O03',#5,'Kuzey Duvar','25cm Tugla Duvar',$,#62,#66,'W-02');

/* Bati Duvar */
#70=IFCCARTESIANPOINT((-3.85,0.,0.35));
#71=IFCAXIS2PLACEMENT3D(#70,#8,#6);
#72=IFCLOCALPLACEMENT(#22,#71);
#73=IFCRECTANGLEPROFILEDEF(.AREA.,'DuvarB',#31,0.25,5.4);
#74=IFCEXTRUDEDAREASOLID(#73,#10,#8,3.2);
#75=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#74));
#76=IFCPRODUCTDEFINITIONSHAPE($,$,(#75));
#77=IFCWALLSTANDARDCASE('7YvctVUKr0kugbFTf53O04',#5,'Bati Duvar','25cm Tugla Duvar',$,#72,#76,'W-03');

/* 4 Kose Kolonu (HEB300 temsili 0.35x0.35) */
#80=IFCRECTANGLEPROFILEDEF(.AREA.,'KolonKesit',#31,0.35,0.35);
#81=IFCEXTRUDEDAREASOLID(#80,#10,#8,3.4);
#82=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#81));
#83=IFCPRODUCTDEFINITIONSHAPE($,$,(#82));

#84=IFCCARTESIANPOINT((-3.75,-2.75,0.35));
#85=IFCAXIS2PLACEMENT3D(#84,#8,#6);
#86=IFCLOCALPLACEMENT(#22,#85);
#87=IFCCOLUMN('7YvctVUKr0kugbFTf53O05',#5,'Kolon K1','Celik Kolon',$,#86,#83,'COL-01');

#88=IFCCARTESIANPOINT((3.75,-2.75,0.35));
#89=IFCAXIS2PLACEMENT3D(#88,#8,#6);
#90=IFCLOCALPLACEMENT(#22,#89);
#91=IFCCOLUMN('7YvctVUKr0kugbFTf53O06',#5,'Kolon K2','Celik Kolon',$,#90,#83,'COL-02');

#92=IFCCARTESIANPOINT((3.75,2.75,0.35));
#93=IFCAXIS2PLACEMENT3D(#92,#8,#6);
#94=IFCLOCALPLACEMENT(#22,#93);
#95=IFCCOLUMN('7YvctVUKr0kugbFTf53O07',#5,'Kolon K3','Celik Kolon',$,#94,#83,'COL-03');

#96=IFCCARTESIANPOINT((-3.75,2.75,0.35));
#97=IFCAXIS2PLACEMENT3D(#96,#8,#6);
#98=IFCLOCALPLACEMENT(#22,#97);
#99=IFCCOLUMN('7YvctVUKr0kugbFTf53O08',#5,'Kolon K4','Celik Kolon',$,#98,#83,'COL-04');

/* Cati Tabliyesi */
#100=IFCCARTESIANPOINT((0.,0.,3.75));
#101=IFCAXIS2PLACEMENT3D(#100,#8,#6);
#102=IFCLOCALPLACEMENT(#22,#101);
#103=IFCRECTANGLEPROFILEDEF(.AREA.,'Cati',#31,8.4,6.4);
#104=IFCEXTRUDEDAREASOLID(#103,#10,#8,0.25);
#105=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#104));
#106=IFCPRODUCTDEFINITIONSHAPE($,$,(#105));
#107=IFCSLAB('7YvctVUKr0kugbFTf53O09',#5,'Cati Dosemesi','Celik Cati Tabliyesi',$,#102,#106,'ROOF-01',.ROOF.);

/* Kat iliskisi */
#110=IFCRELCONTAINEDINSPATIALSTRUCTURE('8YvctVUKr0kugbFTf53O10',#5,$,$,(#47,#57,#67,#77,#87,#91,#95,#99,#107),#23);

/* Ozellik Seti (Pset) */
#120=IFCPROPERTYSINGLEVALUE('Malzeme',$,IFCLABEL('S355 Celik'),$);
#121=IFCPROPERTYSINGLEVALUE('Yukseklik',$,IFCREAL(3.4),$);
#122=IFCPROPERTYSINGLEVALUE('Tasiyici',$,IFCBOOLEAN(.T.),$);
#123=IFCPROPERTYSET('9YvctVUKr0kugbFTf53O11',#5,'Pset_ColumnCommon',$,(#120,#121,#122));
#124=IFCRELDEFINESBYPROPERTIES('9YvctVUKr0kugbFTf53O12',#5,$,$,(#87,#91,#95,#99),#123);

/* Renk stilleri */
#130=IFCCOLOURRGB($,0.52,0.56,0.62);
#131=IFCSURFACESTYLERENDERING(#130,0.,$,$,$,$,$,$,.NOTDEFINED.);
#132=IFCSURFACESTYLE('Beton',.BOTH.,(#131));
#133=IFCPRESENTATIONSTYLEASSIGNMENT((#132));
#134=IFCSTYLEDITEM(#44,(#133),$);

#135=IFCCOLOURRGB($,0.22,0.48,0.78);
#136=IFCSURFACESTYLERENDERING(#135,0.,$,$,$,$,$,$,.NOTDEFINED.);
#137=IFCSURFACESTYLE('CelikMavi',.BOTH.,(#136));
#138=IFCPRESENTATIONSTYLEASSIGNMENT((#137));
#139=IFCSTYLEDITEM(#81,(#138),$);

#140=IFCCOLOURRGB($,0.85,0.82,0.75);
#141=IFCSURFACESTYLERENDERING(#140,0.,$,$,$,$,$,$,.NOTDEFINED.);
#142=IFCSURFACESTYLE('DuvarBej',.BOTH.,(#141));
#143=IFCPRESENTATIONSTYLEASSIGNMENT((#142));
#144=IFCSTYLEDITEM(#54,(#143),$);
#145=IFCSTYLEDITEM(#64,(#143),$);
#146=IFCSTYLEDITEM(#74,(#143),$);

#147=IFCCOLOURRGB($,0.68,0.31,0.24);
#148=IFCSURFACESTYLERENDERING(#147,0.,$,$,$,$,$,$,.NOTDEFINED.);
#149=IFCSURFACESTYLE('CatiKiremit',.BOTH.,(#148));
#150=IFCPRESENTATIONSTYLEASSIGNMENT((#149));
#151=IFCSTYLEDITEM(#104,(#150),$);
ENDSEC;
END-ISO-10303-21;
`;

fs.writeFileSync(path.join(samplesDir, 'ornek-bina.ifc'), sampleIfc, 'utf8');

// 2. Gecerli ISO-10303-21 AP214 STEP dosyasi (200x120x40 mm kati blok + ust silindirik gobek)
function buildStepBox(dx, dy, dz) {
  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('CAD-BIM Viewer Ornek STEP Parca'),'2;1');
FILE_NAME('ornek-parca.step','2026-12-21T12:00:00',('Muhendis'),('CAD-BIM Viewer'),'STEP Gen','CAD-BIM Viewer','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));
ENDSEC;
DATA;
#1 = APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#2);
#2 = APPLICATION_CONTEXT('core data for automotive mechanical design processes');
#3 = SHAPE_DEFINITION_REPRESENTATION(#4,#10);
#4 = PRODUCT_DEFINITION_SHAPE('','',#5);
#5 = PRODUCT_DEFINITION('design','',#6,#9);
#6 = PRODUCT_DEFINITION_FORMATION('','',#7);
#7 = PRODUCT('Taban_Plakasi_200x120x40','Taban Plakasi','',(#8));
#8 = PRODUCT_CONTEXT('',#2,'mechanical');
#9 = PRODUCT_DEFINITION_CONTEXT('part definition',#2,'design');
#10 = ADVANCED_BREP_SHAPE_REPRESENTATION('',(#11,#15),#200);
#11 = AXIS2_PLACEMENT_3D('',#12,#13,#14);
#12 = CARTESIAN_POINT('',(0.,0.,0.));
#13 = DIRECTION('',(0.,0.,1.));
#14 = DIRECTION('',(1.,0.,0.));
#15 = MANIFOLD_SOLID_BREP('Taban Plakasi',#16);
#16 = CLOSED_SHELL('',(#101,#102,#103,#104,#105,#106));

/* 8 Kose Noktasi */
#21 = VERTEX_POINT('',#31); #31 = CARTESIAN_POINT('',(0.,0.,0.));
#22 = VERTEX_POINT('',#32); #32 = CARTESIAN_POINT('',(${dx}.,0.,0.));
#23 = VERTEX_POINT('',#33); #33 = CARTESIAN_POINT('',(${dx}.,${dy}.,0.));
#24 = VERTEX_POINT('',#34); #34 = CARTESIAN_POINT('',(0.,${dy}.,0.));
#25 = VERTEX_POINT('',#35); #35 = CARTESIAN_POINT('',(0.,0.,${dz}.));
#26 = VERTEX_POINT('',#36); #36 = CARTESIAN_POINT('',(${dx}.,0.,${dz}.));
#27 = VERTEX_POINT('',#37); #37 = CARTESIAN_POINT('',(${dx}.,${dy}.,${dz}.));
#28 = VERTEX_POINT('',#38); #38 = CARTESIAN_POINT('',(0.,${dy}.,${dz}.));

/* Yon Vektorleri */
#41 = DIRECTION('',(1.,0.,0.));
#42 = DIRECTION('',(0.,1.,0.));
#43 = DIRECTION('',(0.,0.,1.));
#44 = DIRECTION('',(-1.,0.,0.));
#45 = DIRECTION('',(0.,-1.,0.));
#46 = DIRECTION('',(0.,0.,-1.));

#47 = VECTOR('',#41,1.);
#48 = VECTOR('',#42,1.);
#49 = VECTOR('',#43,1.);

/* 12 Kenar */
#51 = EDGE_CURVE('',#21,#22,#61,.T.); #61 = LINE('',#31,#47);
#52 = EDGE_CURVE('',#22,#23,#62,.T.); #62 = LINE('',#32,#48);
#53 = EDGE_CURVE('',#24,#23,#63,.T.); #63 = LINE('',#34,#47);
#54 = EDGE_CURVE('',#21,#24,#64,.T.); #64 = LINE('',#31,#48);

#55 = EDGE_CURVE('',#25,#26,#65,.T.); #65 = LINE('',#35,#47);
#56 = EDGE_CURVE('',#26,#27,#66,.T.); #66 = LINE('',#36,#48);
#57 = EDGE_CURVE('',#28,#27,#67,.T.); #67 = LINE('',#38,#47);
#58 = EDGE_CURVE('',#25,#28,#68,.T.); #68 = LINE('',#35,#48);

#59 = EDGE_CURVE('',#21,#25,#69,.T.); #69 = LINE('',#31,#49);
#60 = EDGE_CURVE('',#22,#26,#70,.T.); #70 = LINE('',#32,#49);
#71 = EDGE_CURVE('',#23,#27,#72,.T.); #72 = LINE('',#33,#49);
#73 = EDGE_CURVE('',#24,#28,#74,.T.); #74 = LINE('',#34,#49);

/* Alt Yuzey Z=0 (normal -Z) */
#101 = ADVANCED_FACE('',(#111),#121,.T.);
#111 = FACE_OUTER_BOUND('',#131,.T.);
#131 = EDGE_LOOP('',(#141,#142,#143,#144));
#141 = ORIENTED_EDGE('',*,*,#54,.T.);
#142 = ORIENTED_EDGE('',*,*,#53,.T.);
#143 = ORIENTED_EDGE('',*,*,#52,.F.);
#144 = ORIENTED_EDGE('',*,*,#51,.F.);
#121 = PLANE('',#122); #122 = AXIS2_PLACEMENT_3D('',#31,#46,#41);

/* Ust Yuzey Z=dz (normal +Z) */
#102 = ADVANCED_FACE('',(#112),#123,.T.);
#112 = FACE_OUTER_BOUND('',#132,.T.);
#132 = EDGE_LOOP('',(#145,#146,#147,#148));
#145 = ORIENTED_EDGE('',*,*,#55,.T.);
#146 = ORIENTED_EDGE('',*,*,#56,.T.);
#147 = ORIENTED_EDGE('',*,*,#57,.F.);
#148 = ORIENTED_EDGE('',*,*,#58,.F.);
#123 = PLANE('',#124); #124 = AXIS2_PLACEMENT_3D('',#35,#43,#41);

/* On Yuzey Y=0 (normal -Y) */
#103 = ADVANCED_FACE('',(#113),#125,.T.);
#113 = FACE_OUTER_BOUND('',#133,.T.);
#133 = EDGE_LOOP('',(#149,#150,#151,#152));
#149 = ORIENTED_EDGE('',*,*,#51,.T.);
#150 = ORIENTED_EDGE('',*,*,#60,.T.);
#151 = ORIENTED_EDGE('',*,*,#55,.F.);
#152 = ORIENTED_EDGE('',*,*,#59,.F.);
#125 = PLANE('',#126); #126 = AXIS2_PLACEMENT_3D('',#31,#45,#41);

/* Arka Yuzey Y=dy (normal +Y) */
#104 = ADVANCED_FACE('',(#114),#127,.T.);
#114 = FACE_OUTER_BOUND('',#134,.T.);
#134 = EDGE_LOOP('',(#153,#154,#155,#156));
#153 = ORIENTED_EDGE('',*,*,#53,.F.);
#154 = ORIENTED_EDGE('',*,*,#73,.T.);
#155 = ORIENTED_EDGE('',*,*,#57,.T.);
#156 = ORIENTED_EDGE('',*,*,#71,.F.);
#127 = PLANE('',#128); #128 = AXIS2_PLACEMENT_3D('',#34,#42,#41);

/* Sol Yuzey X=0 (normal -X) */
#105 = ADVANCED_FACE('',(#115),#129,.T.);
#115 = FACE_OUTER_BOUND('',#135,.T.);
#135 = EDGE_LOOP('',(#157,#158,#159,#160));
#157 = ORIENTED_EDGE('',*,*,#59,.T.);
#158 = ORIENTED_EDGE('',*,*,#58,.T.);
#159 = ORIENTED_EDGE('',*,*,#73,.F.);
#160 = ORIENTED_EDGE('',*,*,#54,.F.);
#129 = PLANE('',#130); #130 = AXIS2_PLACEMENT_3D('',#31,#44,#42);

/* Sag Yuzey X=dx (normal +X) */
#106 = ADVANCED_FACE('',(#116),#136,.T.);
#116 = FACE_OUTER_BOUND('',#137,.T.);
#137 = EDGE_LOOP('',(#161,#162,#163,#164));
#161 = ORIENTED_EDGE('',*,*,#52,.T.);
#162 = ORIENTED_EDGE('',*,*,#71,.T.);
#163 = ORIENTED_EDGE('',*,*,#56,.F.);
#164 = ORIENTED_EDGE('',*,*,#60,.F.);
#136 = PLANE('',#138); #138 = AXIS2_PLACEMENT_3D('',#32,#41,#42);

/* Renk (Metalik Mavi-Gri) */
#180 = MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#181),#200);
#181 = STYLED_ITEM('color',(#182),#15);
#182 = PRESENTATION_STYLE_ASSIGNMENT((#183));
#183 = SURFACE_STYLE_USAGE(.BOTH.,#184);
#184 = SURFACE_SIDE_STYLE('',(#185));
#185 = SURFACE_STYLE_FILL_AREA(#186);
#186 = FILL_AREA_STYLE('',(#187));
#187 = FILL_AREA_STYLE_COLOUR('',#188);
#188 = COLOUR_RGB('',0.26,0.62,0.58);

#200 = ( GEOMETRIC_REPRESENTATION_CONTEXT(3)
GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#204))
GLOBAL_UNIT_ASSIGNED_CONTEXT((#201,#202,#203))
REPRESENTATION_CONTEXT('Context','3D Context') );
#201 = ( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) );
#202 = ( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) );
#203 = ( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() );
#204 = UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-04),#201,'distance_accuracy_value','confusion accuracy');
#205 = PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#7));
ENDSEC;
END-ISO-10303-21;
`;
}

fs.writeFileSync(path.join(samplesDir, 'ornek-parca.step'), buildStepBox(200, 120, 40), 'utf8');

// 3. Gecerli IGES 5.3 dosyasi (80 kolonluk katı format: 6 adet Entity 128 B-Spline yuzeyden olusan 3B egriselli blok)
function pad80(text, sectionChar, seqNum) {
  const body = text.slice(0, 72).padEnd(72, ' ');
  const seq = String(seqNum).padStart(7, ' ');
  return `${body}${sectionChar}${seq}`;
}

function buildIgesFile() {
  const sLines = [pad80('CAD-BIM Viewer Ornek IGES 3B Modeli (150x100x60 mm)', 'S', 1)];

  const gStr =
    '1H,,1H;,15Hornek-yuzey.iges,15Hornek-yuzey.iges,14HCAD-BIM Viewer,14HCAD-BIM Viewer,32,38,6,308,15,15Hornek-yuzey.iges,1.0,2,2HMM,1,0.01,15H20261221.120000,0.001,1000.,8HMuhendis,14HCAD-BIM Viewer,11,0,15H20261221.120000;';
  const gLines = [];
  for (let i = 0; i < gStr.length; i += 72) {
    gLines.push(pad80(gStr.slice(i, i + 72), 'G', gLines.length + 1));
  }

  // 6 yuzeyli 3B kutu (ust yuzey hafif kubbeli B-Spline yuzey - Entity 128)
  const X = 150, Y = 100, Z = 60;
  const surfaces = [
    // Alt (z=0): 2x2 degree 1x1
    {
      name: 'AltYuzey',
      k1: 1, k2: 1, m1: 1, m2: 1,
      knots1: [0, 0, 1, 1],
      knots2: [0, 0, 1, 1],
      pts: [[0,0,0],[X,0,0],[0,Y,0],[X,Y,0]],
    },
    // Ust (kubbeli 3x3 degree 2x2)
    {
      name: 'KubbeUst',
      k1: 2, k2: 2, m1: 2, m2: 2,
      knots1: [0, 0, 0, 1, 1, 1],
      knots2: [0, 0, 0, 1, 1, 1],
      pts: [
        [0,0,Z], [X/2,0,Z+22], [X,0,Z],
        [0,Y/2,Z+18], [X/2,Y/2,Z+42], [X,Y/2,Z+18],
        [0,Y,Z], [X/2,Y,Z+22], [X,Y,Z],
      ],
    },
    // On (y=0)
    {
      name: 'OnYuzey',
      k1: 1, k2: 1, m1: 1, m2: 1,
      knots1: [0, 0, 1, 1],
      knots2: [0, 0, 1, 1],
      pts: [[0,0,0],[X,0,0],[0,0,Z],[X,0,Z]],
    },
    // Arka (y=Y)
    {
      name: 'ArkaYuz',
      k1: 1, k2: 1, m1: 1, m2: 1,
      knots1: [0, 0, 1, 1],
      knots2: [0, 0, 1, 1],
      pts: [[0,Y,0],[X,Y,0],[0,Y,Z],[X,Y,Z]],
    },
    // Sol (x=0)
    {
      name: 'SolYuzey',
      k1: 1, k2: 1, m1: 1, m2: 1,
      knots1: [0, 0, 1, 1],
      knots2: [0, 0, 1, 1],
      pts: [[0,0,0],[0,Y,0],[0,0,Z],[0,Y,Z]],
    },
    // Sag (x=X)
    {
      name: 'SagYuzey',
      k1: 1, k2: 1, m1: 1, m2: 1,
      knots1: [0, 0, 1, 1],
      knots2: [0, 0, 1, 1],
      pts: [[X,0,0],[X,Y,0],[X,0,Z],[X,Y,Z]],
    },
  ];

  const dLines = [];
  const pLines = [];

  const field8 = (v) => String(v).padStart(8, ' ');

  for (const surf of surfaces) {
    const dPtr = dLines.length + 1;
    const pStart = pLines.length + 1;

    const weights = surf.pts.map(() => '1.0');
    const coords = surf.pts.flat().map((v) => v.toFixed(2));
    const tokens = [
      '128',
      surf.k1, surf.k2, surf.m1, surf.m2,
      0, 0, 1, 0, 0,
      ...surf.knots1,
      ...surf.knots2,
      ...weights,
      ...coords,
      '0.0', '1.0', '0.0', '1.0',
    ];
    const pData = tokens.join(',') + ';';

    // Parameter lines: 64 chars data + 1 space + 7-char dPtr + 'P' + 7-char seq
    const chunks = [];
    for (let i = 0; i < pData.length; i += 64) {
      chunks.push(pData.slice(i, i + 64));
    }
    for (const chunk of chunks) {
      const pSeq = pLines.length + 1;
      const line = `${chunk.padEnd(64, ' ')} ${String(dPtr).padStart(7, ' ')}P${String(pSeq).padStart(7, ' ')}`;
      pLines.push(line);
    }
    const pCount = chunks.length;

    const d1 =
      field8(128) + field8(pStart) + field8(0) + field8(0) +
      field8(0) + field8(0) + field8(0) + field8(0) + '00000000';
    const d2 =
      field8(128) + field8(0) + field8(0) + field8(pCount) +
      field8(0) + field8('') + field8('') + surf.name.slice(0, 8).padStart(8, ' ') + field8(0);

    dLines.push(pad80(d1, 'D', dLines.length + 1));
    dLines.push(pad80(d2, 'D', dLines.length + 1));
  }

  const tBody =
    `S${String(sLines.length).padStart(7, ' ')}` +
    `G${String(gLines.length).padStart(7, ' ')}` +
    `D${String(dLines.length).padStart(7, ' ')}` +
    `P${String(pLines.length).padStart(7, ' ')}`;
  const tLines = [pad80(tBody, 'T', 1)];

  return [...sLines, ...gLines, ...dLines, ...pLines, ...tLines].join('\r\n') + '\r\n';
}

fs.writeFileSync(path.join(samplesDir, 'ornek-yuzey.iges'), buildIgesFile(), 'utf8');
console.log('Ornek IFC, STEP ve IGES dosyalari olusturuldu:', samplesDir);
