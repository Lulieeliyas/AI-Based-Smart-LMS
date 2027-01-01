export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', nativeLabel: 'English', shortLabel: 'EN' },
  { code: 'am', label: 'Amharic', nativeLabel: 'አማርኛ', shortLabel: 'አማ' },
  { code: 'om', label: 'Afaan Oromoo', nativeLabel: 'Afaan Oromoo', shortLabel: 'OM' },
];

export const DEFAULT_LANGUAGE = 'en';

export const normalizeLanguage = (lang) => {
  const code = String(lang || '').trim().toLowerCase();
  if (code === 'am' || code.startsWith('am-') || code === 'amharic') return 'am';
  if (code === 'om' || code.startsWith('om-') || code === 'oromo' || code === 'afaan_oromoo') return 'om';
  return 'en';
};

export const UI_TRANSLATIONS = {
  en: {
    language: {
      label: 'Language',
      preferenceTitle: 'Preferred Language',
      preferenceHelp: 'Choose your preferred language for notifications and interface text.',
      updatedToast: 'Language switched to English',
      saveFailed: 'Saved locally, could not sync language preference to server.',
    },
    nav: {
      notifications: 'Notifications',
      books: 'Books',
      myBorrowings: 'My Borrowings',
      digital: 'Digital',
      digitalManagement: 'Digital Management',
      users: 'Users',
      profile: 'Profile',
      changePassword: 'Change Password',
      logout: 'Logout',
      login: 'Login',
      register: 'Register',
      home: 'Home',
      about: 'About',
    },
    notifications: {
      title: 'Notifications',
      subtitle: 'Stay updated with real-time library activity, due dates, fines, and new resources.',
      newBadge: 'New',
      newCount: '{count} new',
      unreadCount: '{count} unread',
      markAsRead: 'Mark as read',
      markAsUnread: 'Mark as unread',
      markAllRead: 'Mark all as read',
      markSelectedRead: 'Mark selected read',
      markSelectedUnread: 'Mark selected unread',
      delete: 'Delete',
      deleteSelected: 'Delete selected',
      clearRead: 'Clear read',
      confirmClearRead: 'Delete all read notifications?',
      confirmDelete: 'Delete this notification?',
      viewAll: 'View all',
      seeAll: 'See all notifications',
      openTarget: 'Open',
      loading: 'Loading notifications...',
      emptyTitle: 'No notifications',
      emptyFilteredTitle: 'No matching notifications',
      emptySubtitle: "You're all caught up!",
      emptyFilteredSubtitle: 'Try clearing or changing your filters.',
      searchPlaceholder: 'Search notifications...',
      selectAll: 'Select all',
      deselectAll: 'Deselect all',
      selectedCount: '{count} selected',
      loadMore: 'Load more ({remaining} remaining)',
      showingCount: 'Showing {shown} of {total}',
      refresh: 'Refresh',
      retry: 'Retry',
      liveConnected: 'Live updates active',
      liveConnecting: 'Connecting live stream...',
      liveReconnecting: 'Reconnecting...',
      loadError: 'Could not load notifications. Please try again.',
      markedRead: 'Notification marked as read',
      markedUnread: 'Notification marked as unread',
      allMarkedRead: 'All notifications marked as read',
      deleted: 'Notification deleted',
      clearedRead: 'Read notifications cleared',
      bulkUpdated: 'Selected notifications updated',
      actionFailed: 'Could not update notification. Please try again.',
      justNow: 'Just now',
      minutesAgo: '{count}m ago',
      hoursAgo: '{count}h ago',
      daysAgo: '{count}d ago',
      filters: {
        all: 'All',
        unread: 'Unread',
        read: 'Read',
      },
      categories: {
        all: 'All Categories',
        books: 'Books',
        borrowing: 'Borrowing',
        fines: 'Fines & Payments',
        digital: 'Digital Resources',
        reports: 'Reports',
        users: 'Users',
        system: 'System',
      },
      priorities: {
        low: 'Low',
        medium: 'Medium',
        high: 'High',
        urgent: 'Urgent',
      },
      types: {
        borrow_due: 'Borrow Due Reminder',
        overdue: 'Overdue Alert',
        return_confirmation: 'Return Confirmation',
        new_resource: 'New Resource Available',
        system: 'System Notification',
        new_registration: 'New Registration',
        book_added: 'New Book Added',
        book_updated: 'Book Updated',
        book_deleted: 'Book Deleted',
        book_available: 'Book Available',
        borrow_activity: 'Borrowing Activity',
        fine_update: 'Fine Update',
        fine_issued: 'Fine Issued',
        fine_waived: 'Fine Waived',
        fine_payment_successful: 'Fine Payment Confirmed',
        fine_payment_received: 'Fine Payment Received',
        payment_confirmation: 'Payment Confirmation',
        payment_received: 'Payment Received',
        fine_extension_request: 'Fine Extension Request',
        fine_extension_update: 'Fine Extension Update',
        damage_report: 'Damage Report',
        digital_resource_added: 'Digital Resource Added',
        digital_resource_updated: 'Digital Resource Updated',
        digital_resource_deleted: 'Digital Resource Deleted',
        digital_resource_status: 'Digital Resource Status',
      },
    },
  },

  am: {
    language: {
      label: 'ቋንቋ',
      preferenceTitle: 'የሚመረጥ ቋንቋ',
      preferenceHelp: 'ለማሳወቂያዎች እና ለበይነገጽ ጽሑፎች የሚመርጡትን ቋንቋ ይምረጡ።',
      updatedToast: 'ቋንቋ ወደ አማርኛ ተቀይሯል',
      saveFailed: 'በመሣሪያዎ ላይ ተቀምጧል፣ ግን ከአገልጋዩ ጋር ማመሳሰል አልተቻለም።',
    },
    nav: {
      notifications: 'ማሳወቂያዎች',
      books: 'መጽሐፍት',
      myBorrowings: 'የእኔ ብድሮች',
      digital: 'ዲጂታል',
      digitalManagement: 'ዲጂታል አስተዳደር',
      users: 'ተጠቃሚዎች',
      profile: 'መገለጫ',
      changePassword: 'የይለፍ ቃል ቀይር',
      logout: 'ውጣ',
      login: 'ግባ',
      register: 'ተመዝገብ',
      home: 'መነሻ',
      about: 'ስለ ስርዓቱ',
    },
    notifications: {
      title: 'ማሳወቂያዎች',
      subtitle: 'በቤተ መጽሐፍት እንቅስቃሴዎች፣ የመመለሻ ቀናት፣ ቅጣቶች እና አዳዲስ ሀብቶች በቀጥታ መረጃ ያግኙ።',
      newBadge: 'አዲስ',
      newCount: '{count} አዲስ',
      unreadCount: '{count} ያልተነበቡ',
      markAsRead: 'እንደተነበበ ምልክት አድርግ',
      markAsUnread: 'እንዳልተነበበ ምልክት አድርግ',
      markAllRead: 'ሁሉንም እንደተነበቡ ምልክት አድርግ',
      markSelectedRead: 'የተመረጡትን እንደተነበቡ አድርግ',
      markSelectedUnread: 'የተመረጡትን እንዳልተነበቡ አድርግ',
      delete: 'አጥፋ',
      deleteSelected: 'የተመረጡትን አጥፋ',
      clearRead: 'የተነበቡትን አጽዳ',
      confirmClearRead: 'የተነበቡ ማሳወቂያዎችን ሁሉ ማጥፋት ይፈልጋሉ?',
      confirmDelete: 'ይህን ማሳወቂያ ማጥፋት ይፈልጋሉ?',
      viewAll: 'ሁሉንም ይመልከቱ',
      seeAll: 'ሁሉንም ማሳወቂያዎች ይመልከቱ',
      openTarget: 'ክፈት',
      loading: 'ማሳወቂያዎችን በመጫን ላይ...',
      emptyTitle: 'ምንም ማሳወቂያ የለም',
      emptyFilteredTitle: 'ተዛማጅ ማሳወቂያ አልተገኘም',
      emptySubtitle: 'ሁሉንም ማሳወቂያዎች አይተዋል!',
      emptyFilteredSubtitle: 'ማጣሪያዎቹን ለማጽዳት ወይም ለመቀየር ይሞክሩ።',
      searchPlaceholder: 'ማሳወቂያዎችን ይፈልጉ...',
      selectAll: 'ሁሉንም ምረጥ',
      deselectAll: 'ምርጫ አጽዳ',
      selectedCount: '{count} ተመርጠዋል',
      loadMore: 'ተጨማሪ ጫን ({remaining} ቀርተዋል)',
      showingCount: 'ከ{total} ውስጥ {shown} እየታዩ ነው',
      refresh: 'አድስ',
      retry: 'እንደገና ሞክር',
      liveConnected: 'ቀጥታ ማሳወቂያ ንቁ ነው',
      liveConnecting: 'ቀጥታ ግንኙነት በመጀመር ላይ...',
      liveReconnecting: 'እንደገና በመገናኘት ላይ...',
      loadError: 'ማሳወቂያዎችን መጫን አልተቻለም። እባክዎ እንደገና ይሞክሩ።',
      markedRead: 'ማሳወቂያው እንደተነበበ ተመልክቷል',
      markedUnread: 'ማሳወቂያው እንዳልተነበበ ተመልክቷል',
      allMarkedRead: 'ሁሉም ማሳወቂያዎች እንደተነበቡ ተመልክተዋል',
      deleted: 'ማሳወቂያው ተሰርዟል',
      clearedRead: 'የተነበቡ ማሳወቂያዎች ጸድተዋል',
      bulkUpdated: 'የተመረጡ ማሳወቂያዎች ተዘምነዋል',
      actionFailed: 'ማሳወቂያውን ማዘመን አልተቻለም። እባክዎ እንደገና ይሞክሩ።',
      justNow: 'አሁን',
      minutesAgo: 'ከ{count} ደቂቃ በፊት',
      hoursAgo: 'ከ{count} ሰዓት በፊት',
      daysAgo: 'ከ{count} ቀን በፊት',
      filters: {
        all: 'ሁሉም',
        unread: 'ያልተነበቡ',
        read: 'የተነበቡ',
      },
      categories: {
        all: 'ሁሉም ምድቦች',
        books: 'መጽሐፍት',
        borrowing: 'ብድር',
        fines: 'ቅጣቶች እና ክፍያዎች',
        digital: 'ዲጂታል ሀብቶች',
        reports: 'ሪፖርቶች',
        users: 'ተጠቃሚዎች',
        system: 'ስርዓት',
      },
      priorities: {
        low: 'ዝቅተኛ',
        medium: 'መካከለኛ',
        high: 'ከፍተኛ',
        urgent: 'አስቸኳይ',
      },
      types: {
        borrow_due: 'የብድር መመለሻ ማስታወሻ',
        overdue: 'የዘገየ መጽሐፍ ማስጠንቀቂያ',
        return_confirmation: 'የመመለሻ ማረጋገጫ',
        new_resource: 'አዲስ ሀብት ዝግጁ ነው',
        system: 'የስርዓት ማሳወቂያ',
        new_registration: 'አዲስ ተጠቃሚ ምዝገባ',
        book_added: 'አዲስ መጽሐፍ ታክሏል',
        book_updated: 'መጽሐፍ ተዘምኗል',
        book_deleted: 'መጽሐፍ ተሰርዟል',
        book_available: 'መጽሐፍ ዝግጁ ሆኗል',
        borrow_activity: 'የብድር እንቅስቃሴ',
        fine_update: 'የቅጣት ዝመና',
        fine_issued: 'ቅጣት ተጥሏል',
        fine_waived: 'ቅጣት ተሰርዟል',
        fine_payment_successful: 'የቅጣት ክፍያ ተረጋግጧል',
        fine_payment_received: 'የቅጣት ክፍያ ደርሷል',
        payment_confirmation: 'የክፍያ ማረጋገጫ',
        payment_received: 'ክፍያ ደርሷል',
        fine_extension_request: 'የቅጣት ማራዘሚያ ጥያቄ',
        fine_extension_update: 'የቅጣት ማራዘሚያ ዝመና',
        damage_report: 'የጉዳት ሪፖርት',
        digital_resource_added: 'ዲጂታል ሀብት ታክሏል',
        digital_resource_updated: 'ዲጂታል ሀብት ተዘምኗል',
        digital_resource_deleted: 'ዲጂታል ሀብት ተሰርዟል',
        digital_resource_status: 'የዲጂታል ሀብት ሁኔታ',
      },
    },
  },

  om: {
    language: {
      label: 'Afaan',
      preferenceTitle: 'Afaan Filatamaa',
      preferenceHelp: 'Beeksisawwanii fi barreeffamoota fuula sirnaatiif afaan barbaaddan filadhaa.',
      updatedToast: 'Afaan gara Afaan Oromootti jijjiirameera',
      saveFailed: 'Meeshaa keessan irratti olkaa’ameera, garuu gara sarvaraatti hin ergamne.',
    },
    nav: {
      notifications: 'Beeksisawwan',
      books: 'Kitaabota',
      myBorrowings: 'Ergifannaa Koo',
      digital: 'Dijitaalaa',
      digitalManagement: 'Bulchiinsa Dijitaalaa',
      users: 'Fayyadamtoota',
      profile: 'Piroofaayilii',
      changePassword: 'Jecha Darbii Jijjiiri',
      logout: 'Ba’i',
      login: 'Seeni',
      register: 'Galmaa’i',
      home: 'Fuula Jalqabaa',
      about: "Waa'ee Sirnaa",
    },
    notifications: {
      title: 'Beeksisawwan',
      subtitle: 'Sochii mana kitaabaa, guyyaa deebii, adabbii fi qabeenya haaraa kallattiin hordofaa.',
      newBadge: 'Haaraa',
      newCount: '{count} haaraa',
      unreadCount: '{count} hin dubbifamne',
      markAsRead: 'Akka dubbifametti mallatteessi',
      markAsUnread: 'Akka hin dubbifamnetti mallatteessi',
      markAllRead: 'Hunda akka dubbifamanitti mallatteessi',
      markSelectedRead: 'Kanneen filataman dubbifame godhi',
      markSelectedUnread: 'Kanneen filataman hin dubbifamne godhi',
      delete: 'Haqi',
      deleteSelected: 'Kanneen filataman haqi',
      clearRead: 'Kanneen dubbifaman qulqulleessi',
      confirmClearRead: 'Beeksisawwan dubbifaman hunda haquu barbaadduu?',
      confirmDelete: 'Beeksisa kana haquu barbaadduu?',
      viewAll: 'Hunda ilaali',
      seeAll: 'Beeksisawwan hunda ilaali',
      openTarget: 'Bani',
      loading: 'Beeksisawwan fe’aa jira...',
      emptyTitle: 'Beeksisni homaa hin jiru',
      emptyFilteredTitle: 'Beeksisni walsimu hin argamne',
      emptySubtitle: 'Beeksisawwan hunda ilaalteetta!',
      emptyFilteredSubtitle: 'Calaltuuwwan qulqulleessuu ykn jijjiiruu yaali.',
      searchPlaceholder: 'Beeksisawwan barbaadi...',
      selectAll: 'Hunda fili',
      deselectAll: 'Filannoo dhiisi',
      selectedCount: '{count} filatamaniiru',
      loadMore: 'Dabalata fe’i ({remaining} hafe)',
      showingCount: '{total} keessaa {shown} agarsiisaa jira',
      refresh: 'Haaromsi',
      retry: 'Irra deebi’ii yaali',
      liveConnected: 'Haaromsi kallattii hojjechaa jira',
      liveConnecting: 'Walqunnamtii kallattii jalqabaa jira...',
      liveReconnecting: 'Irra deebi’ee walqunnamaa jira...',
      loadError: 'Beeksisawwan fe’uun hin danda’amne. Mee irra deebi’aa yaalaa.',
      markedRead: 'Beeksisni akka dubbifametti mallatteeffameera',
      markedUnread: 'Beeksisni akka hin dubbifamnetti mallatteeffameera',
      allMarkedRead: 'Beeksisawwan hundi akka dubbifamanitti mallatteeffamaniiru',
      deleted: 'Beeksisni haqameera',
      clearedRead: 'Beeksisawwan dubbifaman qulqullaa’aniiru',
      bulkUpdated: 'Beeksisawwan filataman haaromfamaniiru',
      actionFailed: 'Beeksisa haaromsuun hin danda’amne. Mee irra deebi’aa yaalaa.',
      justNow: 'Amma',
      minutesAgo: 'Daqiiqaa {count} dura',
      hoursAgo: 'Sa’aatii {count} dura',
      daysAgo: 'Guyyaa {count} dura',
      filters: {
        all: 'Hunda',
        unread: 'Hin dubbifamne',
        read: 'Dubbifamaniiru',
      },
      categories: {
        all: 'Gosawwan Hunda',
        books: 'Kitaabota',
        borrowing: 'Ergifannaa',
        fines: 'Adabbii fi Kaffaltii',
        digital: 'Qabeenya Dijitaalaa',
        reports: 'Gabaasota',
        users: 'Fayyadamtoota',
        system: 'Sirna',
      },
      priorities: {
        low: 'Gadi aanaa',
        medium: 'Giddugaleessa',
        high: 'Ol’aanaa',
        urgent: 'Ariifachiisaa',
      },
      types: {
        borrow_due: 'Yaadachiisa Guyyaa Deebii',
        overdue: 'Akeekkachiisa Yeroon Darbe',
        return_confirmation: 'Mirkaneessa Deebii Kitaabaa',
        new_resource: 'Qabeenyi Haaraan Argama',
        system: 'Beeksisa Sirnaa',
        new_registration: 'Galmee Fayyadamaa Haaraa',
        book_added: 'Kitaabni Haaraan Dabalameera',
        book_updated: 'Kitaabni Haaromfameera',
        book_deleted: 'Kitaabni Haqameera',
        book_available: 'Kitaabni Amma Ni Argama',
        borrow_activity: 'Sochii Ergifannaa',
        fine_update: 'Haaromsa Adabbii',
        fine_issued: 'Adabbiin Murtaa’eera',
        fine_waived: 'Adabbiin Dhiifameera',
        fine_payment_successful: 'Kaffaltiin Adabbii Mirkanaa’eera',
        fine_payment_received: 'Kaffaltiin Adabbii Gahameera',
        payment_confirmation: 'Mirkaneessa Kaffaltii',
        payment_received: 'Kaffaltiin Gahameera',
        fine_extension_request: 'Gaaffii Dheerina Yeroo Adabbii',
        fine_extension_update: 'Deebii Dheerina Yeroo Adabbii',
        damage_report: 'Gabaasa Miidhaa',
        digital_resource_added: 'Qabeenyi Dijitaalaa Dabalameera',
        digital_resource_updated: 'Qabeenyi Dijitaalaa Haaromfameera',
        digital_resource_deleted: 'Qabeenyi Dijitaalaa Haqameera',
        digital_resource_status: 'Haala Qabeenya Dijitaalaa',
      },
    },
  },
};

export const NOTIFICATION_CONTENT_TEMPLATES = {
  borrow_due: {
    en: {
      title: 'Book Due Soon',
      message: "Your borrowed book '{title}' is due on {due_date}. Please return it on time.",
    },
    am: {
      title: 'የመጽሐፍ መመለሻ ቀን ቀርቧል',
      message: "የተዋሱት መጽሐፍ '{title}' በ{due_date} መመለስ አለበት። እባክዎ በወቅቱ ይመልሱት።",
    },
    om: {
      title: 'Guyyaan Deebii Kitaabaa Dhiyaateera',
      message: "Kitaabni ergifattan '{title}' guyyaa {due_date}tti deebi'uu qaba. Mee yeroon deebisaa.",
    },
  },
  overdue: {
    en: {
      title: 'Book Overdue',
      message: "Your borrowed book '{title}' is {days} days overdue. Please return it immediately.",
    },
    am: {
      title: 'የመጽሐፍ መመለሻ ጊዜ አልፏል',
      message: "የተዋሱት '{title}' መጽሐፍ ከመመለሻ ቀኑ {days} ቀናት አልፎታል። እባክዎ በአስቸኳይ ይመልሱት።",
    },
    om: {
      title: 'Yeroon Deebii Kitaabaa Darbeera',
      message: "Kitaabni ergifattan '{title}' guyyaa {days} yeroon irra darbeera. Mee hatattamaan deebisaa.",
    },
  },
  return_confirmation: {
    en: {
      title: 'Book Returned',
      message: "You have successfully returned '{title}'.",
    },
    am: {
      title: 'መጽሐፍ ተመልሷል',
      message: "'{title}' መጽሐፍን በተሳካ ሁኔታ መልሰዋል።",
    },
    om: {
      title: 'Kitaabni Deebi’eera',
      message: "Kitaaba '{title}' milkaa'inaan deebistaniittu.",
    },
  },
  book_added: {
    en: {
      title: 'Book Added: {title}',
      message: "'{title}'{author_clause} was added to the library catalog.",
    },
    am: {
      title: 'አዲስ መጽሐፍ ታክሏል፦ {title}',
      message: "'{title}'{author_clause} ወደ ቤተ መጽሐፍት ካታሎግ ታክሏል።",
    },
    om: {
      title: 'Kitaabni Dabalameera: {title}',
      message: "'{title}'{author_clause} tarree kitaabota mana kitaabaatti dabalameera.",
    },
  },
  book_updated: {
    en: {
      title: 'Book Updated: {title}',
      message: "'{title}'{author_clause} was updated in the library catalog.",
    },
    am: {
      title: 'መጽሐፍ ተዘምኗል፦ {title}',
      message: "'{title}'{author_clause} በቤተ መጽሐፍት ካታሎግ ውስጥ ተዘምኗል።",
    },
    om: {
      title: 'Kitaabni Haaromfameera: {title}',
      message: "'{title}'{author_clause} tarree kitaabota mana kitaabaa keessatti haaromfameera.",
    },
  },
  book_deleted: {
    en: {
      title: 'Book Deleted: {title}',
      message: "'{title}'{author_clause} was removed from the library catalog.",
    },
    am: {
      title: 'መጽሐፍ ተሰርዟል፦ {title}',
      message: "'{title}'{author_clause} ከቤተ መጽሐፍት ካታሎግ ተሰርዟል።",
    },
    om: {
      title: 'Kitaabni Haqameera: {title}',
      message: "'{title}'{author_clause} tarree kitaabota mana kitaabaa keessaa haqameera.",
    },
  },
  book_newly_added_available: {
    en: {
      title: 'New Book Available: {title}',
      message: "'{title}'{author_clause} is now available in the library.",
    },
    am: {
      title: 'አዲስ መጽሐፍ ዝግጁ ነው፦ {title}',
      message: "'{title}'{author_clause} አሁን በቤተ መጽሐፍት ውስጥ ይገኛል።",
    },
    om: {
      title: 'Kitaabni Haaraan Ni Argama: {title}',
      message: "'{title}'{author_clause} amma mana kitaabaa keessatti ni argama.",
    },
  },
  book_now_available: {
    en: {
      title: 'Book Available: {title}',
      message: "'{title}'{author_clause} is now available to borrow or read.",
    },
    am: {
      title: 'መጽሐፍ ዝግጁ ሆኗል፦ {title}',
      message: "'{title}'{author_clause} አሁን ለብድር ወይም ለንባብ ዝግጁ ሆኗል።",
    },
    om: {
      title: 'Kitaabni Amma Ni Argama: {title}',
      message: "'{title}'{author_clause} amma ergifachuuf ykn dubbisuuf qophiidha.",
    },
  },
  book_available: {
    en: {
      title: 'Book Available: {title}',
      message: "'{title}'{author_clause} is now available in the library.",
    },
    am: {
      title: 'መጽሐፍ ዝግጁ ሆኗል፦ {title}',
      message: "'{title}'{author_clause} አሁን በቤተ መጽሐፍት ውስጥ ዝግጁ ነው።",
    },
    om: {
      title: 'Kitaabni Amma Ni Argama: {title}',
      message: "'{title}'{author_clause} amma mana kitaabaa keessatti ni argama.",
    },
  },
  borrow_request_submitted: {
    en: {
      title: 'Borrowing Request Submitted',
      message: "Your request for '{title}' is waiting for librarian approval.",
    },
    am: {
      title: 'የብድር ጥያቄ ቀርቧል',
      message: "ለ'{title}' ያቀረቡት የብድር ጥያቄ የቤተ መጽሐፍት ባለሙያ ማረጋገጫ እየጠበቀ ነው።",
    },
    om: {
      title: 'Gaaffiin Ergifannaa Ergameera',
      message: "Gaaffiin keessan kitaaba '{title}'f dhiyaate mirkaneessa ogeessa mana kitaabaa eegaa jira.",
    },
  },
  borrow_request_approved: {
    en: {
      title: 'Borrowing Request Approved',
      message: "Your request for '{title}' was approved. Due date: {due_date}.",
    },
    am: {
      title: 'የብድር ጥያቄ ጸድቋል',
      message: "ለ'{title}' ያቀረቡት የብድር ጥያቄ ጸድቋል። የመመለሻ ቀን፦ {due_date}።",
    },
    om: {
      title: 'Gaaffiin Ergifannaa Mirkanaa’eera',
      message: "Gaaffiin keessan kitaaba '{title}'f dhiyaate mirkanaa'eera. Guyyaan deebii: {due_date}.",
    },
  },
  borrow_request_rejected: {
    en: {
      title: 'Borrowing Request Rejected',
      message: "Your request for '{title}' was rejected by the librarian.",
    },
    am: {
      title: 'የብድር ጥያቄ ውድቅ ተደርጓል',
      message: "ለ'{title}' ያቀረቡት የብድር ጥያቄ በቤተ መጽሐፍት ባለሙያው ውድቅ ተደርጓል።",
    },
    om: {
      title: 'Gaaffiin Ergifannaa Kuffifameera',
      message: "Gaaffiin keessan kitaaba '{title}'f dhiyaate ogeessa mana kitaabaatiin fudhatama dhabeera.",
    },
  },
  borrow_request_closed: {
    en: {
      title: 'Borrowing Request Closed',
      message: "Your pending request for '{title}' was closed.",
    },
    am: {
      title: 'የብድር ጥያቄ ተዘግቷል',
      message: "ለ'{title}' የነበረዎት በመጠባበቅ ላይ ያለ ጥያቄ ተዘግቷል።",
    },
    om: {
      title: 'Gaaffiin Ergifannaa Cufameera',
      message: "Gaaffiin keessan kitaaba '{title}' irratti eegaa ture cufameera.",
    },
  },
  return_fine_required: {
    en: {
      title: 'Fine Payment Required for Return',
      message: "A fine of ETB {amount} applies to '{title}'. Please pay and upload your receipt to complete the return.",
    },
    am: {
      title: 'ለመመለስ የቅጣት ክፍያ ያስፈልጋል',
      message: "ለ'{title}' ETB {amount} ቅጣት ተመዝግቧል። መመለሱን ለማጠናቀቅ እባክዎ ክፍያ ይፈጽሙ እና ደረሰኝ ያስገቡ።",
    },
    om: {
      title: 'Deebisuuf Kaffaltiin Adabbii Barbaachisa',
      message: "Kitaaba '{title}' irratti adabbiin ETB {amount} jira. Deebii xumuruuf kaffalaatii nagahee olkaa'aa.",
    },
  },
  return_request_submitted: {
    en: {
      title: 'Return Request Submitted',
      message: "Your return request for '{title}' was sent to the librarian.",
    },
    am: {
      title: 'የመመለሻ ጥያቄ ቀርቧል',
      message: "ለ'{title}' ያቀረቡት የመመለሻ ጥያቄ ወደ ቤተ መጽሐፍት ባለሙያው ተልኳል።",
    },
    om: {
      title: 'Gaaffiin Deebii Ergameera',
      message: "Gaaffiin deebii kitaaba '{title}' gara ogeessa mana kitaabaatti ergameera.",
    },
  },
  return_inspection_completed: {
    en: {
      title: 'Return Inspection Completed',
      message: "Inspection completed for '{title}'. Inspection fine: ETB {fine}.",
    },
    am: {
      title: 'የመመለሻ ምርመራ ተጠናቋል',
      message: "የ'{title}' መመለሻ ምርመራ ተጠናቋል። የምርመራ ቅጣት፦ ETB {fine}።",
    },
    om: {
      title: 'Sakatta’iinsi Deebii Xumurameera',
      message: "Sakatta'iinsi kitaaba '{title}' xumurameera. Adabbiin sakatta'iinsaa: ETB {fine}.",
    },
  },
  borrow_fine_payment_verified: {
    en: {
      title: 'Fine Payment Verified',
      message: 'Your payment (Ref: {tx_ref}) was verified. All fines for this borrowing are settled.',
    },
    am: {
      title: 'የቅጣት ክፍያ ተረጋግጧል',
      message: 'ክፍያዎ (ማጣቀሻ፦ {tx_ref}) ተረጋግጧል። ለዚህ ብድር የነበረው ቅጣት ሁሉ ተከፍሏል።',
    },
    om: {
      title: 'Kaffaltiin Adabbii Mirkanaa’eera',
      message: 'Kaffaltiin keessan (Wabii: {tx_ref}) mirkanaa’eera. Adabbiin ergifannaa kanaa hundi xumurameera.',
    },
  },
  return_confirmed: {
    en: {
      title: 'Book Return Confirmed',
      message: "The return of '{title}' has been finalized.",
    },
    am: {
      title: 'የመጽሐፍ መመለስ ተረጋግጧል',
      message: "የ'{title}' መመለስ በተሳካ ሁኔታ ተጠናቋል።",
    },
    om: {
      title: 'Deebiin Kitaabaa Mirkanaa’eera',
      message: "Deebiin kitaaba '{title}' guutummaatti mirkanaa’eera.",
    },
  },
  book_issued_by_librarian: {
    en: {
      title: 'Book Issued by Librarian',
      message: "'{title}' has been issued to you. Due date: {due_date}.",
    },
    am: {
      title: 'መጽሐፍ በቤተ መጽሐፍት ባለሙያ ተሰጥቷል',
      message: "'{title}' መጽሐፍ ተሰጥቶዎታል። የመመለሻ ቀን፦ {due_date}።",
    },
    om: {
      title: 'Kitaabni Ogeessaan Kennameera',
      message: "Kitaabni '{title}' isiniif kennameera. Guyyaan deebii: {due_date}.",
    },
  },
  borrowing_renewed: {
    en: {
      title: 'Borrowing Renewed',
      message: "Borrowing for '{title}' has been extended to {due_date}.",
    },
    am: {
      title: 'የብድር ጊዜ ተራዝሟል',
      message: "የ'{title}' ብድር ጊዜ እስከ {due_date} ድረስ ተራዝሟል።",
    },
    om: {
      title: 'Ergifannaan Haaromfameera',
      message: "Yeroon ergifannaa kitaaba '{title}' hanga {due_date}tti dheeressameera.",
    },
  },
  librarian_borrow_requested: {
    en: {
      title: 'New Borrowing Request',
      message: "{username} requested to borrow '{title}'.",
    },
    am: {
      title: 'አዲስ የብድር ጥያቄ',
      message: "{username} '{title}' መጽሐፍን ለመዋስ ጠይቀዋል።",
    },
    om: {
      title: 'Gaaffii Ergifannaa Haaraa',
      message: "{username} kitaaba '{title}' ergifachuuf gaafateera.",
    },
  },
  librarian_return_requested: {
    en: {
      title: 'New Return Request',
      message: "{username} requested to return '{title}'.",
    },
    am: {
      title: 'አዲስ የመመለሻ ጥያቄ',
      message: "{username} '{title}' መጽሐፍን ለመመለስ ጠይቀዋል።",
    },
    om: {
      title: 'Gaaffii Deebii Haaraa',
      message: "{username} kitaaba '{title}' deebisuuf gaafateera.",
    },
  },
  fine_payment_confirmed: {
    en: {
      title: 'Fine Payment Confirmed',
      message: 'Your payment of ETB {amount} for Fine #{fine_id} (Ref: {tx_ref}) was verified.',
    },
    am: {
      title: 'የቅጣት ክፍያ ተረጋግጧል',
      message: 'ለቅጣት #{fine_id} የከፈሉት ETB {amount} (ማጣቀሻ፦ {tx_ref}) ተረጋግጧል።',
    },
    om: {
      title: 'Kaffaltiin Adabbii Mirkanaa’eera',
      message: 'Kaffaltiin keessan ETB {amount} Adabbii #{fine_id}f (Wabii: {tx_ref}) mirkanaa’eera.',
    },
  },
  fine_payment_received: {
    en: {
      title: 'Fine Payment Received',
      message: '{username} paid ETB {amount} for Fine #{fine_id} (Ref: {tx_ref}).',
    },
    am: {
      title: 'የቅጣት ክፍያ ደርሷል',
      message: '{username} ለቅጣት #{fine_id} ETB {amount} ከፍለዋል (ማጣቀሻ፦ {tx_ref})።',
    },
    om: {
      title: 'Kaffaltiin Adabbii Gahameera',
      message: '{username} Adabbii #{fine_id}f ETB {amount} kaffaleera (Wabii: {tx_ref}).',
    },
  },
  fine_report_submitted: {
    en: {
      title: 'New Fine Report Submitted',
      message: '{username} submitted a {reason} report. Please review the report.',
    },
    am: {
      title: 'አዲስ የቅጣት ሪፖርት ቀርቧል',
      message: '{username} የ{reason} ሪፖርት አቅርበዋል። እባክዎ ሪፖርቱን ይገምግሙ።',
    },
    om: {
      title: 'Gabaasni Adabbii Haaraan Dhiyaateera',
      message: '{username} gabaasa {reason} dhiyeesseera. Mee gabaasa kana ilaalaa.',
    },
  },
  fine_report_approved: {
    en: {
      title: 'Fine Report Approved',
      message: 'Your {reason} report was approved. ETB {amount} added to fines. Note: {note}',
    },
    am: {
      title: 'የቅጣት ሪፖርት ጸድቋል',
      message: 'የ{reason} ሪፖርትዎ ጸድቋል። ETB {amount} ወደ ቅጣቶች ታክሏል። ማስታወሻ፦ {note}',
    },
    om: {
      title: 'Gabaasni Adabbii Mirkanaa’eera',
      message: 'Gabaasni keessan {reason} mirkanaa’eera. ETB {amount} adabbiitti dabalameera. Yaada: {note}',
    },
  },
  fine_report_rejected: {
    en: {
      title: 'Fine Report Rejected',
      message: 'Your {reason} report was rejected. Note: {note}',
    },
    am: {
      title: 'የቅጣት ሪፖርት ውድቅ ተደርጓል',
      message: 'የ{reason} ሪፖርትዎ ውድቅ ተደርጓል። ማስታወሻ፦ {note}',
    },
    om: {
      title: 'Gabaasni Adabbii Kuffifameera',
      message: 'Gabaasni keessan {reason} fudhatama dhabeera. Yaada: {note}',
    },
  },
  fine_extension_requested: {
    en: {
      title: 'New Fine Extension Request',
      message: '{username} requested an extension for fine #{fine_id} until {requested_until}.',
    },
    am: {
      title: 'አዲስ የቅጣት ማራዘሚያ ጥያቄ',
      message: '{username} ለቅጣት #{fine_id} እስከ {requested_until} የክፍያ ጊዜ እንዲራዘም ጠይቀዋል።',
    },
    om: {
      title: 'Gaaffii Dheerina Yeroo Adabbii Haaraa',
      message: '{username} adabbii #{fine_id}f hanga {requested_until}tti yeroon akka dheeratu gaafateera.',
    },
  },
  fine_extension_approved: {
    en: {
      title: 'Fine Extension Approved',
      message: 'Your extension for fine #{fine_id} was approved. New deadline: {approved_until}. Note: {note}',
    },
    am: {
      title: 'የቅጣት ማራዘሚያ ጸድቋል',
      message: 'ለቅጣት #{fine_id} የጠየቁት ማራዘሚያ ጸድቋል። አዲስ የመክፈያ ቀን፦ {approved_until}። ማስታወሻ፦ {note}',
    },
    om: {
      title: 'Dheerinni Yeroo Adabbii Mirkanaa’eera',
      message: 'Gaaffiin dheerina yeroo adabbii #{fine_id} mirkanaa’eera. Guyyaa xumuraa haaraa: {approved_until}. Yaada: {note}',
    },
  },
  fine_extension_rejected: {
    en: {
      title: 'Fine Extension Rejected',
      message: 'Your extension request for fine #{fine_id} was rejected. Note: {note}',
    },
    am: {
      title: 'የቅጣት ማራዘሚያ ውድቅ ተደርጓል',
      message: 'ለቅጣት #{fine_id} ያቀረቡት የማራዘሚያ ጥያቄ ውድቅ ተደርጓል። ማስታወሻ፦ {note}',
    },
    om: {
      title: 'Dheerinni Yeroo Adabbii Kuffifameera',
      message: 'Gaaffiin dheerina yeroo adabbii #{fine_id} fudhatama dhabeera. Yaada: {note}',
    },
  },
  fine_issued: {
    en: {
      title: 'New Library Fine Issued',
      message: 'A fine of ETB {amount} ({reason}) was issued: {description}',
    },
    am: {
      title: 'አዲስ የቤተ መጽሐፍት ቅጣት ተጥሏል',
      message: 'ETB {amount} ({reason}) ቅጣት ተጥሏል፦ {description}',
    },
    om: {
      title: 'Adabbiin Mana Kitaabaa Haaraan Murtaa’eera',
      message: 'Adabbiin ETB {amount} ({reason}) murtaa’eera: {description}',
    },
  },
  fine_waived: {
    en: {
      title: 'Library Fine Waived',
      message: 'Your fine #{fine_id} (ETB {amount}) was waived. Note: {note}',
    },
    am: {
      title: 'የቤተ መጽሐፍት ቅጣት ተሰርዟል',
      message: 'ቅጣት #{fine_id} (ETB {amount}) ተሰርዟል። ማስታወሻ፦ {note}',
    },
    om: {
      title: 'Adabbiin Mana Kitaabaa Dhiifameera',
      message: 'Adabbiin keessan #{fine_id} (ETB {amount}) dhiifameera. Yaada: {note}',
    },
  },
  fine_manual_payment_recorded: {
    en: {
      title: 'In-Person Fine Payment Recorded',
      message: 'A payment of ETB {amount} for Fine #{fine_id} (Ref: {tx_ref}) was recorded by {username}.',
    },
    am: {
      title: 'በአካል የቅጣት ክፍያ ተመዝግቧል',
      message: 'ለቅጣት #{fine_id} ETB {amount} ክፍያ (ማጣቀሻ፦ {tx_ref}) በ{username} ተመዝግቧል።',
    },
    om: {
      title: 'Kaffaltiin Adabbii Qaamaa Galmaa’eera',
      message: 'Kaffaltiin ETB {amount} Adabbii #{fine_id}f (Wabii: {tx_ref}) {username}n galmaa’eera.',
    },
  },
  payment_receipt_uploaded: {
    en: {
      title: 'Payment Receipt Uploaded',
      message: '{username} uploaded a receipt of ETB {amount} for Fine #{fine_id} (Ref: {tx_ref}). Please review.',
    },
    am: {
      title: 'የክፍያ ደረሰኝ ተሰቅሏል',
      message: '{username} ለቅጣት #{fine_id} የETB {amount} ደረሰኝ ሰቅለዋል (ማጣቀሻ፦ {tx_ref})። እባክዎ ይገምግሙ።',
    },
    om: {
      title: 'Nagaheen Kaffaltii Olkaa’ameera',
      message: '{username} Adabbii #{fine_id}f nagahee ETB {amount} olkaa’eera (Wabii: {tx_ref}). Mee ilaalaa.',
    },
  },
  payment_receipt_approved: {
    en: {
      title: 'Payment Receipt Approved',
      message: 'Your receipt for ETB {amount} (Fine #{fine_id}) was approved.',
    },
    am: {
      title: 'የክፍያ ደረሰኝ ጸድቋል',
      message: 'ለቅጣት #{fine_id} የሰቀሉት የETB {amount} ደረሰኝ ጸድቋል።',
    },
    om: {
      title: 'Nagaheen Kaffaltii Mirkanaa’eera',
      message: 'Nagaheen keessan ETB {amount} (Adabbii #{fine_id}) mirkanaa’eera.',
    },
  },
  payment_receipt_rejected: {
    en: {
      title: 'Payment Receipt Rejected',
      message: 'Your receipt for Fine #{fine_id} was rejected.{note_clause}',
    },
    am: {
      title: 'የክፍያ ደረሰኝ ውድቅ ተደርጓል',
      message: 'ለቅጣት #{fine_id} የሰቀሉት ደረሰኝ ውድቅ ተደርጓል።{note_clause}',
    },
    om: {
      title: 'Nagaheen Kaffaltii Kuffifameera',
      message: 'Nagaheen keessan Adabbii #{fine_id}f fudhatama dhabeera.{note_clause}',
    },
  },
  digital_resource_added: {
    en: {
      title: 'Digital Resource Added: {title}',
      message: "Digital resource '{title}' was added.",
    },
    am: {
      title: 'ዲጂታል ሀብት ታክሏል፦ {title}',
      message: "ዲጂታል ሀብት '{title}' ታክሏል።",
    },
    om: {
      title: 'Qabeenyi Dijitaalaa Dabalameera: {title}',
      message: "Qabeenyi dijitaalaa '{title}' dabalameera.",
    },
  },
  digital_resource_updated: {
    en: {
      title: 'Digital Resource Updated: {title}',
      message: "Digital resource '{title}' was updated.",
    },
    am: {
      title: 'ዲጂታል ሀብት ተዘምኗል፦ {title}',
      message: "ዲጂታል ሀብት '{title}' ተዘምኗል።",
    },
    om: {
      title: 'Qabeenyi Dijitaalaa Haaromfameera: {title}',
      message: "Qabeenyi dijitaalaa '{title}' haaromfameera.",
    },
  },
  digital_resource_deleted: {
    en: {
      title: 'Digital Resource Deleted: {title}',
      message: "Digital resource '{title}' was removed.",
    },
    am: {
      title: 'ዲጂታል ሀብት ተሰርዟል፦ {title}',
      message: "ዲጂታል ሀብት '{title}' ተሰርዟል።",
    },
    om: {
      title: 'Qabeenyi Dijitaalaa Haqameera: {title}',
      message: "Qabeenyi dijitaalaa '{title}' haqameera.",
    },
  },
  digital_resource_status: {
    en: {
      title: 'Digital Resource Status: {title}',
      message: "Digital resource '{title}' status changed to {status}.",
    },
    am: {
      title: 'የዲጂታል ሀብት ሁኔታ፦ {title}',
      message: "የዲጂታል ሀብት '{title}' ሁኔታ ወደ {status} ተቀይሯል።",
    },
    om: {
      title: 'Haala Qabeenya Dijitaalaa: {title}',
      message: "Haalli qabeenya dijitaalaa '{title}' gara {status}tti jijjiirameera.",
    },
  },
  new_digital_resource: {
    en: {
      title: 'New Digital Resource: {title}',
      message: "Digital resource '{title}' is now available to access.",
    },
    am: {
      title: 'አዲስ ዲጂታል ሀብት፦ {title}',
      message: "ዲጂታል ሀብት '{title}' አሁን ለመጠቀም ዝግጁ ነው።",
    },
    om: {
      title: 'Qabeenya Dijitaalaa Haaraa: {title}',
      message: "Qabeenyi dijitaalaa '{title}' amma itti fayyadamuuf qophiidha.",
    },
  },
  new_registration: {
    en: {
      title: 'New User Registration',
      message: 'New {role} registration: {username} ({email}).',
    },
    am: {
      title: 'አዲስ ተጠቃሚ ምዝገባ',
      message: 'አዲስ የ{role} ምዝገባ፦ {username} ({email})።',
    },
    om: {
      title: 'Galmee Fayyadamaa Haaraa',
      message: 'Galmeen {role} haaraa: {username} ({email}).',
    },
  },
  report_submitted: {
    en: {
      title: 'New Report Submitted',
      message: '{username} submitted a report: {title}',
    },
    am: {
      title: 'አዲስ ሪፖርት ቀርቧል',
      message: '{username} ሪፖርት አቅርበዋል፦ {title}',
    },
    om: {
      title: 'Gabaasni Haaraan Dhiyaateera',
      message: '{username} gabaasa dhiyeesseera: {title}',
    },
  },
  report_forwarded: {
    en: {
      title: 'Report Forwarded by Librarian',
      message: '{username} forwarded "{title}" for administrator review.',
    },
    am: {
      title: 'ሪፖርት በቤተ መጽሐፍት ባለሙያ ተላልፏል',
      message: '{username} "{title}"ን ለአስተዳዳሪ ግምገማ አስተላልፈዋል።',
    },
    om: {
      title: 'Gabaasni Ogeessaan Dabarfameera',
      message: '{username} "{title}" gamaaggama bulchaatiif dabarseera.',
    },
  },
};

export function interpolate(template, params = {}) {
  if (!template) return '';
  return String(template).replace(/\{(\w+)\}/g, (_, key) => {
    const value = params[key];
    return value !== undefined && value !== null ? String(value) : '';
  });
}
