/* 關卡資料。seas 是同一關的幾片海域，程式要全部走得通。
   地圖：# 岩石  . 水  S 起點  F 受困的朋友  P 珍珠  D 閘門
   data 是 diver.h 會回傳的資料；must 是 [正規式, 沒寫到時的提示]；leak 表示不能漏記憶體；closed 表示結束時閘門要關著。 */
const LEVELS = [
{ name: '分號蟹', art: 'crab', t: '第一次發動', topic: '入水：指令與分號',
  html: `<p>海溝很黑，只聽得到螃蟹夾東西的聲音。寫幾行指令，讓 Py 游到分號蟹身邊。</p><p><code>py.right(4);</code> 會往右游 4 格。照著地圖數格子就好，撞到岩石就算失敗。</p>`,
  start: `int main() {
    py.right(4);
    // 接下來要往哪裡？

    return 0;
}`, sol: `int main() {
    py.right(4);
    py.down(2);
    py.right(3);
    return 0;
}`, hints: ['右 4 格之後，下面有一條路，往下 2 格。', '最後再往右 3 格。每行都要有分號。'],
  seas: [{ map: ['##########', '#S.P..####', '#####.####', '#####.P.F#', '##########'] }],
  end: '程式從 int main() 開始，一行一行往下走，每個指令用分號結尾。' },

{ name: '除法河豚', art: 'puffer', t: '一個數字，兩個方向', topic: '淺灘：整數除法與餘數',
  html: `<p>河豚傳來一個數字 <code>py.sonar()</code>。百位數以上是往右的格數，剩下的是往下的格數：<code>403</code> 就是右 4、下 3。</p><p>每片海域的數字都不同，所以要用算的，不能寫死。</p>`,
  start: `int main() {
    int code = py.sonar();
    // 用 / 和 % 把 code 拆成兩個數字

    return 0;
}`, sol: `int main() {
    int code = py.sonar();
    py.right(code / 100);
    py.down(code % 100);
    return 0;
}`, hints: ['int 除以 int 會丟掉小數：403 / 100 是 4。', '403 % 100 是 3，剛好是往下的格數。'], api: ['int py.sonar()', '讀取聲納傳來的整數'],
  seas: [{ map: ['########', '#S.P..##', '#####.##', '#####P##', '#####F##', '########'], data: { sonar: 403 } }, { map: ['##########', '#S..P...##', '#######.##', '#######F##', '##########'], data: { sonar: 602 } }],
  end: '/ 拿到商，% 拿到餘數。拆數字、換算單位、判斷奇偶都靠這一對。' },

{ name: '分岔章魚', art: 'octo', t: '看一眼再轉彎', topic: '海流分岔：if 與 else if',
  html: `<p>章魚躲在岔路後面，每片海域開的路不一樣：有時往上，有時往下，有時兩邊都是岩石。</p><p><code>py.see('u')</code> 會看上面那格，回傳一個字元，岩石是 <code>'#'</code>。方向有 <code>'u' 'd' 'l' 'r'</code>。</p>`,
  start: `int main() {
    py.right(3);
    // 上面不是岩石就往上 2 格，不然看看下面

    py.right(2);
    return 0;
}`, sol: `int main() {
    py.right(3);
    if (py.see('u') != '#') {
        py.up(2);
    } else if (py.see('d') != '#') {
        py.down(2);
    }
    py.right(2);
    return 0;
}`, hints: ["if (py.see('u') != '#') { py.up(2); }", "後面接 else if (py.see('d') != '#')。兩邊都不通時，什麼都不用做。"],
  seas: [{ map: ['########', '####..F#', '####P###', '#S.P.###', '########'] }, { map: ['########', '#S.P.###', '####P###', '####..F#', '########'] }, { map: ['########', '#S.P..F#', '########'] }],
  end: "if / else if 由上往下，只走第一個成立的。比較字元要用單引號 '#'。" },

{ name: '迴圈鰻', art: 'eel', t: '不知道有多長', topic: '漩渦：while',
  html: `<p>迴圈鰻的隧道每次長度都不一樣。往右游到撞牆前停下來，再往下游到底，牠就在那裡。</p><p>不知道要跑幾圈，就是 <code>while</code> 出場的時候。</p>`,
  start: `int main() {
    // 右邊不是岩石，就往右一格


    // 下面不是岩石，就往下一格

    return 0;
}`, sol: `int main() {
    while (py.see('r') != '#') {
        py.right();
    }
    while (py.see('d') != '#') {
        py.down();
    }
    return 0;
}`, hints: ["while (py.see('r') != '#') { py.right(); }", '再寫一個往下的 while。py.right() 不寫數字就是 1 格。'], must: [[/\bwhile\b|\bfor\b/, '這關要用迴圈']],
  seas: [{ map: ['########', '#S.P..##', '#####.##', '#####P##', '#####F##', '########'] }, { map: ['#####', '#SP.#', '###.#', '###F#', '#####'] }, { map: ['##########', '#S..P..P.#', '########.#', '########F#', '##########'] }],
  end: '每圈之前先看條件。只要條件總有一天會變成 false，迴圈就會停。' },

{ name: '複製水母', art: 'jelly', t: '會重複的階梯', topic: '珊瑚工坊：函式與參數',
  html: `<p>這裡是三階海底階梯，每一階都是「往右幾格，再往下 1 格」，寬度依序是 2、3、1。</p><p>寫一個函式 <code>stair(int w)</code>，讓 <code>main</code> 裡的三行能用。函式要放在 <code>main</code> 上面。</p>`,
  start: `// 在這裡寫函式 stair


int main() {
    stair(2);
    stair(3);
    stair(1);
    return 0;
}`, sol: `void stair(int w) {
    py.right(w);
    py.down();
}

int main() {
    stair(2);
    stair(3);
    stair(1);
    return 0;
}`, hints: ['沒有要交回東西，回傳型別寫 void。', 'void stair(int w) { … } 裡面往右 w 格，再往下 1 格。'], must: [[/void\s+stair\s*\(\s*int\s+\w+\s*\)/, '要寫出函式 void stair(int w)'], [/stair\s*\(\s*3\s*\)/, 'main 裡的 stair(3); 要留著']],
  seas: [{ map: ['##########', '#S.P######', '###.P..###', '######.P##', '#######F##', '##########'] }],
  end: '重複的動作取個名字就是函式，會變的部分寫成參數。' },

{ name: '沙丁魚群', art: 'school', t: '跟著魚群轉彎', topic: '魚群：vector 走訪',
  html: `<p>沙丁魚傳來一串數字 <code>py.signal()</code>，型別是 <code>vector&lt;int&gt;</code>。對每個數字 x：往右 x 格，再往下 1 格。</p><p>每片海域的數字個數也不同。</p>`,
  start: `int main() {
    vector<int> path = py.signal();
    // 走訪 path

    return 0;
}`, sol: `int main() {
    vector<int> path = py.signal();
    for (int x : path) {
        py.right(x);
        py.down();
    }
    return 0;
}`, hints: ['for (int x : path) { … } 會依序拿出每個數字。', '大括號裡先 py.right(x); 再 py.down();'], must: [[/\bfor\b|\bwhile\b/, '用迴圈走訪 vector']], api: ['vector<int> py.signal()', '讀取魚群傳來的一串數字'],
  seas: [{ map: ['#########', '#S..#####', '###.P####', '####..P.#', '#######F#', '#########'], data: { signal: [2, 1, 3] } }, { map: ['########', '#S.#####', '##..P..#', '######F#', '########'], data: { signal: [1, 4] } }],
  end: 'for (int x : v) 一次拿一個，不用管編號，也不會超出範圍。' },

{ name: '密碼比目魚', art: 'flat', t: '會走路的字串', topic: '藏寶圖：string 與 char',
  html: `<p>比目魚的紙條 <code>py.note()</code> 長這樣：<code>R3D2R3</code>。一個字母是方向（U D L R），後面一個數字是格數。</p><p>每兩個字元一組讀完整張紙條。別忘了 <code>'3'</code> 不等於 <code>3</code>。</p>`,
  start: `int main() {
    string s = py.note();
    for (int i = 0; i < s.size(); i += 2) {
        char dir = s[i];
        int n = 0;   // 把 s[i + 1] 變成真正的數字

        // 依照 dir 決定往哪游
    }
    return 0;
}`, sol: `int main() {
    string s = py.note();
    for (int i = 0; i < s.size(); i += 2) {
        char dir = s[i];
        int n = s[i + 1] - '0';
        switch (dir) {
            case 'U': py.up(n); break;
            case 'D': py.down(n); break;
            case 'L': py.left(n); break;
            case 'R': py.right(n); break;
        }
    }
    return 0;
}`, hints: ["int n = s[i + 1] - '0';", "用 switch (dir)，或四個 if / else if。用 switch 時每個 case 都要 break。"], api: ['string py.note()', '讀取紙條上的字串'],
  seas: [{ map: ['#########', '#S.P.####', '####.####', '####.P.F#', '#########'], data: { note: 'R3D2R3' } }, { map: ['########', '#S###F##', '#.###.##', '#.P...##', '########'], data: { note: 'D2R4U2' } }, { map: ['######', '#S..##', '##.P##', '##F###', '######'], data: { note: 'R2D1L1D1' } }],
  end: "char 背後是號碼，減掉 '0' 就變成真正的數字。" },

{ name: '鏡像魟', art: 'ray', t: '分身與本尊', topic: '雙子影：參考 &',
  html: `<p>鏡像魟有個怪脾氣：函式拿到 <code>Diver d</code> 時，會變出一隻半透明的<b>分身</b>，函式結束就消失。</p><p><code>scout</code> 故意派分身去數格子，這是對的。但是數字沒傳回來，<code>swim</code> 也只有分身在游。加上兩個 <code>&amp;</code>，把程式修好。</p>`,
  start: `// 分身去探路，數出右邊能走幾格
void scout(Diver d, int steps) {
    while (d.see('r') != '#') {
        d.right();
        steps++;
    }
}

// 本尊要真的游過去
void swim(Diver d, int steps) {
    d.right(steps);
    d.down(2);
}

int main() {
    int steps = 0;
    scout(py, steps);
    swim(py, steps);
    return 0;
}`, sol: `// 分身去探路，數出右邊能走幾格
void scout(Diver d, int& steps) {
    while (d.see('r') != '#') {
        d.right();
        steps++;
    }
}

// 本尊要真的游過去
void swim(Diver& d, int steps) {
    d.right(steps);
    d.down(2);
}

int main() {
    int steps = 0;
    scout(py, steps);
    swim(py, steps);
    return 0;
}`, hints: ['scout 改的 steps 是影本。想改到外面的，參數要寫 int& steps。', 'swim 要動到本尊，參數寫 Diver& d。'], must: [[/scout\s*\(\s*Diver\s+\w+\s*,/, 'scout 要派分身去，參數保持 Diver d'], [/swim\s*\(\s*py/, '讓 swim(py, steps) 帶本尊過去']],
  seas: [{ map: ['########', '#S.P..##', '#####P##', '#####F##', '########'] }, { map: ['######', '#SP.##', '###.##', '###F##', '######'] }],
  end: '沒有 & 是影本，有 & 是本尊。想改到外面，就要有 &。' },

{ name: '燈籠魚', art: 'angler', t: '也許有一扇門', topic: '深淵座標：指標與 nullptr',
  html: `<p><code>py.door()</code> 給你一張寫著門鎖位址的紙條（<code>int*</code>）。把那個位址裡的值改成 1，閘門就會打開。</p><p>有些海域沒有門，這時紙條是空白的 <code>nullptr</code>，照著走過去會當場崩潰。</p>`,
  start: `int main() {
    int* p = py.door();
    // 有門才開門

    while (py.see('r') != '#') {
        py.right();
    }
    return 0;
}`, sol: `int main() {
    int* p = py.door();
    if (p != nullptr) {
        *p = 1;
    }
    while (py.see('r') != '#') {
        py.right();
    }
    return 0;
}`, hints: ['*p = 1; 會改到門鎖的值，p = … 只會改紙條。', 'if (p != nullptr) { *p = 1; }'], api: ['int* py.door()', '門鎖的位址，沒有門時是 nullptr'],
  seas: [{ map: ['#########', '#S.P.D.F#', '#########'] }, { map: ['########', '#S.P..F#', '########'] }],
  end: '*p 是照地址走過去。走之前先確認紙條不是空白的。' },

{ name: '洩漏幽靈船', art: 'ship', t: '把貨箱還回去', topic: '沉船貨艙：new、delete 與鏈結',
  html: `<p>幽靈船的貨箱一個串著一個，全都是用 <code>new</code> 租來的。每個 <code>Crate</code> 有 <code>step</code>（往右幾格）和 <code>next</code>（下一箱的位址，最後一箱是 <code>nullptr</code>）。</p><p>沿著貨箱前進，每用完一箱就 <code>delete</code>。漏掉任何一箱，船都不會放行。</p>`,
  start: `int main() {
    Crate* head = py.cargo();
    while (head != nullptr) {
        py.right(head->step);
        head = head->next;   // 這樣走，舊的那箱怎麼辦？
    }
    return 0;
}`, sol: `int main() {
    Crate* head = py.cargo();
    while (head != nullptr) {
        py.right(head->step);
        Crate* next = head->next;
        delete head;
        head = next;
    }
    return 0;
}`, hints: ['delete 之後就不能再讀 head->next，所以要先抄下來。', 'Crate* next = head->next; 然後 delete head; 最後 head = next;'], leak: true, api: ['Crate* py.cargo()', '第一個貨箱的位址，裡面有 step 和 next'],
  seas: [{ map: ['#########', '#S.PP..F#', '#########'], data: { cargo: [2, 1, 3] } }, { map: ['#######', '#S.P.F#', '#######'], data: { cargo: [4] } }],
  end: '先抄下一個的地址，再還這一個，才走過去。順序錯了就是懸空指標。' },

{ name: '封裝寄居蟹', art: 'hermit', t: '自己的氧氣瓶', topic: '生物圖鑑：class 與建構子',
  html: `<p>寄居蟹要一個可靠的殼。寫一個 <code>class Tank</code>，讓 <code>main</code> 能用：</p><ul><li><code>Tank t(5);</code> 建立時放進 5 單位氧氣</li><li><code>t.use();</code> 用掉 1 單位</li><li><code>t.empty()</code> 用完了就回傳 <code>true</code></li></ul><p>氧氣量要放在 <code>private</code>。</p>`,
  start: `class Tank {
public:


private:

};

int main() {
    Tank t(py.sonar());
    while (!t.empty()) {
        t.use();
        py.right();
    }
    py.down(2);
    return 0;
}`, sol: `class Tank {
public:
    Tank(int a) : air(a) {}
    void use() { if (air > 0) air--; }
    bool empty() const { return air == 0; }
private:
    int air;
};

int main() {
    Tank t(py.sonar());
    while (!t.empty()) {
        t.use();
        py.right();
    }
    py.down(2);
    return 0;
}`, hints: ['private 裡放 int air;，建構子寫 Tank(int a) : air(a) {}', 'void use() { air--; } 和 bool empty() const { return air == 0; }'], must: [[/private\s*:\s*\w/, '氧氣量要放在 private: 下面'], [/Tank\s+t\s*\(/, 'main 裡的 Tank t(py.sonar()); 要留著']], api: ['int py.sonar()', '讀取聲納傳來的整數'],
  seas: [{ map: ['########', '#S.P..##', '#####P##', '#####F##', '########'], data: { sonar: 4 } }, { map: ['######', '#SP..#', '####.#', '####F#', '######'], data: { sonar: 3 } }],
  end: '資料藏在 private，外面只能透過公開函式使用，就不會被亂改。' },

{ name: '雙頭海鰻', art: 'moray', t: '離開時一定會關', topic: '共生關係：解構子與 RAII',
  html: `<p>閘門後面關著凶猛的海流，通過後一定要關上。可是 <code>cross</code> 有兩個出口，每個出口都記得關很容易漏掉。</p><p>寫一個 <code>class Gate</code>：出生時呼叫 <code>py.openGate();</code>，消失時呼叫 <code>py.closeGate();</code>。</p>`,
  start: `class Gate {
public:
    // 建構子：開門

    // 解構子：關門

};

void cross() {
    Gate g;
    py.right(6);
    if (py.see('d') == 'P') {   // 下面有珍珠，順路撿
        py.down();
        py.up();
        return;                 // 從這裡離開也要關門
    }
}

int main() {
    cross();
    py.right();
    return 0;
}`, sol: `class Gate {
public:
    Gate() { py.openGate(); }
    ~Gate() { py.closeGate(); }
};

void cross() {
    Gate g;
    py.right(6);
    if (py.see('d') == 'P') {   // 下面有珍珠，順路撿
        py.down();
        py.up();
        return;                 // 從這裡離開也要關門
    }
}

int main() {
    cross();
    py.right();
    return 0;
}`, hints: ['建構子和類別同名：Gate() { py.openGate(); }', '解構子前面加 ~：~Gate() { py.closeGate(); }'], closed: true, must: [[/~\s*Gate\s*\(/, '要寫出解構子 ~Gate()']], api: ['py.openGate()、py.closeGate()', '打開、關上閘門'],
  seas: [{ map: ['##########', '#S.DP...F#', '#######P##', '##########'] }, { map: ['##########', '#S.D.P..F#', '##########'] }],
  end: '借寫在建構子，還寫在解構子。不管從哪個出口離開，都一定會還。' },

{ name: '變形烏賊', art: 'squid', t: '三種帶路的方式', topic: '進化樹：繼承與 virtual',
  html: `<p>嚮導有三種，每種帶路方式不同，但都是 <code>Guide</code>。<code>Flat</code> 已經寫好，請補上：</p><ul><li><code>Ray</code>：往下 1 格</li><li><code>Squid</code>：往上 2 格</li></ul><p><code>main</code> 會照紙條的順序請牠們出場。</p>`,
  start: `class Guide {
public:
    virtual void lead() const = 0;
    virtual ~Guide() {}
};

class Flat : public Guide {
public:
    void lead() const override { py.right(2); }
};

// 在這裡寫 Ray 和 Squid


int main() {
    vector<unique_ptr<Guide>> team;
    string s = py.note();
    for (char c : s) {
        if (c == 'F') team.push_back(make_unique<Flat>());
        else if (c == 'R') team.push_back(make_unique<Ray>());
        else team.push_back(make_unique<Squid>());
    }
    for (auto& g : team) g->lead();
    return 0;
}`, sol: `class Guide {
public:
    virtual void lead() const = 0;
    virtual ~Guide() {}
};

class Flat : public Guide {
public:
    void lead() const override { py.right(2); }
};

class Ray : public Guide {
public:
    void lead() const override { py.down(); }
};

class Squid : public Guide {
public:
    void lead() const override { py.up(2); }
};

int main() {
    vector<unique_ptr<Guide>> team;
    string s = py.note();
    for (char c : s) {
        if (c == 'F') team.push_back(make_unique<Flat>());
        else if (c == 'R') team.push_back(make_unique<Ray>());
        else team.push_back(make_unique<Squid>());
    }
    for (auto& g : team) g->lead();
    return 0;
}`, hints: ['照著 Flat 抄一份，改類別名稱和 lead 的內容。', 'class Ray : public Guide { public: void lead() const override { py.down(); } }; 最後的分號別漏掉。'], must: [[/class\s+Ray\s*:\s*public\s+Guide/, 'Ray 要繼承 Guide'], [/class\s+Squid\s*:\s*public\s+Guide/, 'Squid 要繼承 Guide']], api: ['string py.note()', '讀取紙條上的字串'],
  seas: [{ map: ['########', '#S.P####', '###..P##', '#####F##', '########'], data: { note: 'FRFR' } }, { map: ['#######', '#S#..F#', '#.#P###', '#...###', '#######'], data: { note: 'RRFSF' } }],
  end: 'main 只認得 Guide，實際動作由每個物件自己決定。加新嚮導時，走訪那行一個字都不用改。' },

{ name: '海溝巨獸', art: 'kraken', t: '最後的上升海流', topic: '海底之城：sort 與 lambda',
  html: `<p>海面的光就在上面。巨獸指出幾道海流 <code>py.currents()</code>，但順序是亂的。每道 <code>Current</code> 有 <code>depth</code> 和 <code>step</code>。</p><p>把海流<b>由深到淺</b>排好，再依序：往右 step 格，往上 1 格。</p>`,
  start: `int main() {
    vector<Current> v = py.currents();
    // 用 sort 和 lambda，depth 大的排前面

    for (const Current& c : v) {
        py.right(c.step);
        py.up();
    }
    return 0;
}`, sol: `int main() {
    vector<Current> v = py.currents();
    sort(v.begin(), v.end(), [](const Current& a, const Current& b) {
        return a.depth > b.depth;
    });
    for (const Current& c : v) {
        py.right(c.step);
        py.up();
    }
    return 0;
}`, hints: ['lambda 在回答「a 要排在 b 前面嗎？」：深的在前，就是 a.depth > b.depth。', 'sort(v.begin(), v.end(), [](const Current& a, const Current& b) { return a.depth > b.depth; });'], must: [[/\bsort\s*\(/, '這關要用 sort']], api: ['vector<Current> py.currents()', '每道海流有 int depth 和 int step'],
  seas: [{ map: ['#########', '#######F#', '######..#', '###.P..##', '#S..#####', '#########'], data: { currents: [[200, 1], [900, 2], [500, 3]] } }, { map: ['######', '####F#', '##.P.#', '#S.###', '######'], data: { currents: [[300, 2], [800, 1]] } }],
  end: '把規則寫成 lambda 交給 sort。規則只能用 > 或 <，不能用 >=。' },
];

/* diver.h：整個海底世界。會被放進玩家的 #include "diver.h" 那一行，所以全部壓成一行，行號才對得上。
   動作用 ~代號~ 印出來，畫面再照著播放。小寫是分身的動作。 */
function diverH(sea) {
  const d = sea.data || {}, q = s => JSON.stringify(s), m = sea.map;
  const r = m.findIndex(l => l.includes('S')), c = m[r].indexOf('S'), hasDoor = m.some(l => l.includes('D'));
  const cur = (d.currents || []).map(([a, b]) => `{ Current x; x.depth = ${a}; x.step = ${b}; v.push_back(x); }`).join(' ');
  const cargo = [...(d.cargo || [])].reverse().map(n => `{ Crate* x = new Crate; x->step = ${n}; x->next = h; h = x; }`).join(' ');
  return `using namespace std;
struct Crate { int step; Crate* next; };
struct Current { int depth; int step; };
int door_ = 0;
vector<string> sea_ = {${m.map(q).join(', ')}};
class Diver {
public:
  Diver(int a, int b) : r(a), c(b), n(0), shown(false), me(nullptr) {}
  int boot_() { me = this; return 0; }
  ~Diver() { if (this != me && shown) cout << "~x~"; }
  void up(int k = 1) { go(-1, 0, k, 'U'); }
  void down(int k = 1) { go(1, 0, k, 'D'); }
  void left(int k = 1) { go(0, -1, k, 'L'); }
  void right(int k = 1) { go(0, 1, k, 'R'); }
  char see(char w) const { int a = r; int b = c; if (w == 'u') a--; else if (w == 'd') a++; else if (w == 'l') b--; else if (w == 'r') b++; char t = sea_[a][b]; if (t == 'S') return '.'; return t; }
  int pearls() const { return n; }
  int sonar() const { return ${d.sonar || 0}; }
  string note() const { return ${q(d.note || '')}; }
  vector<int> signal() const { vector<int> v; ${(d.signal || []).map(x => `v.push_back(${x});`).join(' ')} return v; }
  vector<Current> currents() const { vector<Current> v; ${cur} return v; }
  Crate* cargo() const { Crate* h = nullptr; ${cargo} return h; }
  int* door() const { ${hasDoor ? 'return &door_;' : 'return nullptr;'} }
  void openGate() { door_ = 1; cout << "~O~"; }
  void closeGate() { door_ = 0; cout << "~C~"; }
private:
  int r; int c; int n; bool shown; Diver* me;
  void go(int dr, int dc, int k, char w) {
    bool ghost = this != me; char e = w; if (ghost) e = w + 32; if (ghost && !shown) { shown = true; cout << "~g" << r << "," << c << "~"; }
    for (int i = 0; i < k; i++) {
      char t = sea_[r + dr][c + dc];
      if (t == '#' || (t == 'D' && door_ == 0)) { if (ghost) cout << "~b" << w << "~"; else cout << "~B" << w << "~"; return; }
      if (t == 'D') cout << "~O~";
      r += dr; c += dc; cout << "~" << e << "~";
      if (t == 'P' && !ghost) { n++; sea_[r][c] = '.'; }
    }
  }
};
Diver py(${r}, ${c});
int ready_ = py.boot_();`.replace(/\n\s*/g, ' ');
}
